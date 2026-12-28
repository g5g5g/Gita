-- ============================================================================
-- CoverFlow REAPER Bridge v2.0 (coverflow_bridge.lua)
-- Pure stock REAPER ReaScript — NO external dependencies (no SWS/LuaSocket).
--
-- Communication:
--   CoverFlow sends JSON commands via REAPER Built-in Web Interface:
--     POST/GET /_/SET/EXTSTATE/CoverFlow/cmd/<url-encoded-json>
--   This script polls ExtState("CoverFlow", "cmd") via reaper.defer(), executes
--   operations atomically, and writes responses to ExtState("CoverFlow", "ack").
--
-- v2.0 Commands:
--   - ping, setup_session, arm_tracks, set_time_selection
--   - start_practice (looped playback without recording)
--   - start_record (classic OR musical pre-roll time-selection auto-punch)
--   - stop, restart_take, mark_take_done
--   - set_playrate (0.5..1.0+ with Preserve Pitch toggle 40671)
--   - apply_fx_chain (load .RfxChain on primary guitar track while keeping DI Input recording)
-- ============================================================================

local SECTION = "CoverFlow"
local BRIDGE_VERSION = "2.0.0"

-- ---------------------------------------------------------------------------
-- Minimal pure-Lua JSON encoder/decoder
-- ---------------------------------------------------------------------------
local function json_escape(str)
  str = tostring(str)
  str = str:gsub("\\", "\\\\")
  str = str:gsub('"', '\\"')
  str = str:gsub("\b", "\\b")
  str = str:gsub("\f", "\\f")
  str = str:gsub("\n", "\\n")
  str = str:gsub("\r", "\\r")
  str = str:gsub("\t", "\\t")
  return '"' .. str .. '"'
end

local function is_array(tbl)
  local count = 0
  for k, _ in pairs(tbl) do
    if type(k) ~= "number" or k <= 0 or math.floor(k) ~= k then
      return false
    end
    count = count + 1
  end
  return count == #tbl
end

local function json_encode(val)
  local t = type(val)
  if val == nil then
    return "null"
  elseif t == "boolean" then
    return val and "true" or "false"
  elseif t == "number" then
    if val ~= val or val == math.huge or val == -math.huge then
      return "0"
    end
    return string.format("%.6g", val)
  elseif t == "string" then
    return json_escape(val)
  elseif t == "table" then
    if is_array(val) then
      local parts = {}
      for i = 1, #val do
        parts[i] = json_encode(val[i])
      end
      return "[" .. table.concat(parts, ",") .. "]"
    else
      local parts = {}
      for k, v in pairs(val) do
        parts[#parts + 1] = json_escape(k) .. ":" .. json_encode(v)
      end
      return "{" .. table.concat(parts, ",") .. "}"
    end
  end
  return "null"
end

local function json_decode(str)
  local pos = 1
  local len = #str

  local function skip_ws()
    while pos <= len do
      local b = str:byte(pos)
      if b == 32 or b == 9 or b == 10 or b == 13 then
        pos = pos + 1
      else
        break
      end
    end
  end

  local parse_value

  local function parse_string()
    pos = pos + 1 -- skip opening quote
    local out = {}
    while pos <= len do
      local c = str:sub(pos, pos)
      if c == '"' then
        pos = pos + 1
        return table.concat(out)
      elseif c == "\\" then
        pos = pos + 1
        local esc = str:sub(pos, pos)
        if esc == "n" then out[#out + 1] = "\n"
        elseif esc == "r" then out[#out + 1] = "\r"
        elseif esc == "t" then out[#out + 1] = "\t"
        elseif esc == "b" then out[#out + 1] = "\b"
        elseif esc == "f" then out[#out + 1] = "\f"
        elseif esc == "u" then
          local hex = str:sub(pos + 1, pos + 4)
          local code = tonumber(hex, 16)
          if code and utf8 and utf8.char then
            out[#out + 1] = utf8.char(code)
          elseif code and code < 128 then
            out[#out + 1] = string.char(code)
          end
          pos = pos + 4
        else
          out[#out + 1] = esc
        end
        pos = pos + 1
      else
        out[#out + 1] = c
        pos = pos + 1
      end
    end
    error("Unterminated string")
  end

  local function parse_number()
    local start = pos
    while pos <= len do
      local c = str:sub(pos, pos)
      if c:match("[%d%+%-%.eE]") then
        pos = pos + 1
      else
        break
      end
    end
    return tonumber(str:sub(start, pos - 1)) or 0
  end

  local function parse_array()
    pos = pos + 1
    local arr = {}
    skip_ws()
    if str:sub(pos, pos) == "]" then
      pos = pos + 1
      return arr
    end
    while pos <= len do
      skip_ws()
      arr[#arr + 1] = parse_value()
      skip_ws()
      local c = str:sub(pos, pos)
      if c == "," then
        pos = pos + 1
      elseif c == "]" then
        pos = pos + 1
        return arr
      else
        error("Expected ',' or ']'")
      end
    end
    error("Unterminated array")
  end

  local function parse_object()
    pos = pos + 1
    local obj = {}
    skip_ws()
    if str:sub(pos, pos) == "}" then
      pos = pos + 1
      return obj
    end
    while pos <= len do
      skip_ws()
      if str:sub(pos, pos) ~= '"' then
        error("Expected string key")
      end
      local key = parse_string()
      skip_ws()
      if str:sub(pos, pos) ~= ":" then
        error("Expected ':'")
      end
      pos = pos + 1
      skip_ws()
      obj[key] = parse_value()
      skip_ws()
      local c = str:sub(pos, pos)
      if c == "," then
        pos = pos + 1
      elseif c == "}" then
        pos = pos + 1
        return obj
      else
        error("Expected ',' or '}'")
      end
    end
    error("Unterminated object")
  end

  parse_value = function()
    skip_ws()
    local c = str:sub(pos, pos)
    if c == '"' then return parse_string()
    elseif c == "{" then return parse_object()
    elseif c == "[" then return parse_array()
    elseif c == "t" then pos = pos + 4; return true
    elseif c == "f" then pos = pos + 5; return false
    elseif c == "n" then pos = pos + 4; return nil
    else return parse_number()
    end
  end

  local ok, result = pcall(parse_value)
  if not ok then
    return nil, result
  end
  return result, nil
end

-- ---------------------------------------------------------------------------
-- Helper utilities for REAPER tracks, FX chains & recorded take snapshots
-- ---------------------------------------------------------------------------
local take_snapshot_guids = {}
local last_take_window = { startSec = 0, endSec = 0 }
local last_telemetry_time = 0
local active_fx_preset_id = nil

local function hex_to_native_color(hex)
  if type(hex) ~= "string" then return 0 end
  local clean = hex:gsub("#", "")
  if #clean ~= 6 then return 0 end
  local r = tonumber(clean:sub(1, 2), 16) or 0
  local g = tonumber(clean:sub(3, 4), 16) or 0
  local b = tonumber(clean:sub(5, 6), 16) or 0
  return reaper.ColorToNative(r, g, b) | 0x1000000
end

local function get_track_role(track)
  local ok, role = reaper.GetSetMediaTrackInfo_String(track, "P_EXT:CoverFlowRole", "", false)
  if ok and role and role ~= "" then
    return role
  end
  return nil
end

local function set_track_role(track, role)
  reaper.GetSetMediaTrackInfo_String(track, "P_EXT:CoverFlowRole", tostring(role), true)
end

local function find_track_by_role(role)
  local count = reaper.CountTracks(0)
  for i = 0, count - 1 do
    local tr = reaper.GetTrack(0, i)
    if get_track_role(tr) == role then
      return tr, i
    end
  end
  return nil, -1
end

local function ensure_track(preferred_index, name, role, color_hex)
  local existing = find_track_by_role(role)
  if existing then
    reaper.GetSetMediaTrackInfo_String(existing, "P_NAME", name, true)
    if color_hex then
      reaper.SetMediaTrackInfo_Value(existing, "I_CUSTOMCOLOR", hex_to_native_color(color_hex))
    end
    return existing
  end
  local count = reaper.CountTracks(0)
  local insert_idx = math.min(preferred_index, count)
  reaper.InsertTrackAtIndex(insert_idx, true)
  local tr = reaper.GetTrack(0, insert_idx)
  reaper.GetSetMediaTrackInfo_String(tr, "P_NAME", name, true)
  set_track_role(tr, role)
  if color_hex then
    reaper.SetMediaTrackInfo_Value(tr, "I_CUSTOMCOLOR", hex_to_native_color(color_hex))
  end
  return tr
end

local function get_input_tracks()
  local list = {}
  local count = reaper.CountTracks(0)
  for i = 0, count - 1 do
    local tr = reaper.GetTrack(0, i)
    local role = get_track_role(tr)
    if role and role:sub(1, 6) == "input:" then
      list[#list + 1] = tr
    end
  end
  return list
end

local function configure_input_track(tr, cfg)
  local ch = tonumber(cfg.inputChannel) or 2
  if ch < 1 then ch = 1 end
  -- REAPER I_RECINPUT: mono = (ch-1), stereo = 1024 + (ch-1)
  local rec_input = cfg.isStereo and (1024 + (ch - 1)) or (ch - 1)
  reaper.SetMediaTrackInfo_Value(tr, "I_RECINPUT", rec_input)
  reaper.SetMediaTrackInfo_Value(tr, "I_RECARM", cfg.arm and 1 or 0)
  reaper.SetMediaTrackInfo_Value(tr, "I_RECMON", cfg.monitor and 1 or 0)
  reaper.SetMediaTrackInfo_Value(tr, "I_RECMODE", 0) -- Always Record: input DI (clean audio)
  if cfg.name then
    reaper.GetSetMediaTrackInfo_String(tr, "P_NAME", tostring(cfg.name), true)
  end
end

local function get_item_guid(item)
  local ok, guid = reaper.GetSetMediaItemInfo_String(item, "GUID", "", false)
  if ok then return guid end
  return nil
end

local function snapshot_existing_items()
  local set = {}
  local input_tracks = get_input_tracks()
  for _, tr in ipairs(input_tracks) do
    local item_count = reaper.CountTrackMediaItems(tr)
    for j = 0, item_count - 1 do
      local item = reaper.GetTrackMediaItem(tr, j)
      local guid = get_item_guid(item)
      if guid then
        set[guid] = true
      end
    end
  end
  take_snapshot_guids = set
end

local function collect_new_items_on_input_tracks()
  local found = {}
  local input_tracks = get_input_tracks()
  for _, tr in ipairs(input_tracks) do
    local item_count = reaper.CountTrackMediaItems(tr)
    for j = 0, item_count - 1 do
      local item = reaper.GetTrackMediaItem(tr, j)
      local guid = get_item_guid(item)
      if guid and not take_snapshot_guids[guid] then
        found[#found + 1] = { track = tr, item = item, guid = guid }
      end
    end
  end
  return found
end

local function clear_backing_track_items(tr)
  for i = reaper.CountTrackMediaItems(tr) - 1, 0, -1 do
    local item = reaper.GetTrackMediaItem(tr, i)
    reaper.DeleteTrackMediaItem(tr, item)
  end
end

local function select_only_track(tr)
  reaper.Main_OnCommand(40297, 0) -- Unselect all tracks
  if tr then
    reaper.SetTrackSelected(tr, true)
  end
end

local function ensure_preserve_pitch(enabled)
  -- Action 40671: Transport: Toggle preserve pitch in audio items when changing master playrate
  local state = reaper.GetToggleCommandState(40671)
  if enabled and state == 0 then
    reaper.Main_OnCommand(40671, 0)
  elseif (not enabled) and state == 1 then
    reaper.Main_OnCommand(40671, 0)
  end
end

-- Replace the <FXCHAIN ...> chunk of a track cleanly while preserving routing, arm, and clean DI rec mode
local function replace_track_fx_chain(tr, filepath)
  if not filepath or filepath == "" then
    -- Clear FX chain safely via native API
    local fx_count = reaper.TrackFX_GetCount(tr)
    for i = fx_count - 1, 0, -1 do
      reaper.TrackFX_Delete(tr, i)
    end
    reaper.SetMediaTrackInfo_Value(tr, "I_RECMODE", 0)
    return true, "FX chain cleared"
  end

  if not reaper.file_exists(filepath) then
    return false, "FX chain file not found: " .. filepath
  end

  local f = io.open(filepath, "rb")
  if not f then
    return false, "Cannot read FX chain file: " .. filepath
  end
  local chain_raw = f:read("*a") or ""
  f:close()

  chain_raw = chain_raw:gsub("\r\n", "\n")
  local fx_block
  if chain_raw:match("^%s*<FXCHAIN") then
    fx_block = chain_raw
    if not fx_block:match("\n$") then fx_block = fx_block .. "\n" end
  else
    fx_block = "<FXCHAIN\nSHOW 0\nLASTSEL 0\nDOCKED 0\n" .. chain_raw
    if not fx_block:match("\n$") then fx_block = fx_block .. "\n" end
    fx_block = fx_block .. ">\n"
  end

  local ok, chunk = reaper.GetTrackStateChunk(tr, "", false)
  if not ok or not chunk then
    return false, "Failed to read track state chunk"
  end

  -- Strip existing <FXCHAIN ... > block with proper nesting depth tracking
  local out_lines = {}
  local in_fx = false
  local fx_depth = 0
  local inserted = false

  local lines = {}
  for line in (chunk .. "\n"):gmatch("([^\n]*)\n") do
    lines[#lines + 1] = line
  end

  for idx, line in ipairs(lines) do
    local trimmed = line:match("^%s*(.-)%s*$")
    if in_fx then
      if trimmed:sub(1, 1) == "<" then
        fx_depth = fx_depth + 1
      elseif trimmed == ">" then
        fx_depth = fx_depth - 1
        if fx_depth <= 0 then
          in_fx = false
          out_lines[#out_lines + 1] = fx_block:gsub("\n$", "")
          inserted = true
        end
      end
    else
      if trimmed:match("^<FXCHAIN") then
        in_fx = true
        fx_depth = 1
      elseif idx == #lines and trimmed == "" then
        -- skip trailing blank line generated by gmatch
      else
        out_lines[#out_lines + 1] = line
      end
    end
  end

  if not inserted then
    -- Insert new <FXCHAIN block right before the closing '>' of <TRACK
    local insert_pos = #out_lines
    for i = #out_lines, 1, -1 do
      if out_lines[i]:match("^%s*>%s*$") then
        insert_pos = i
        break
      end
    end
    table.insert(out_lines, insert_pos, fx_block:gsub("\n$", ""))
  end

  local new_chunk = table.concat(out_lines, "\n") .. "\n"
  local set_ok = reaper.SetTrackStateChunk(tr, new_chunk, false)
  -- Guarantee recording stays pure DI input (never post-FX output!)
  reaper.SetMediaTrackInfo_Value(tr, "I_RECMODE", 0)
  if not set_ok then
    return false, "Failed to apply FX chain chunk"
  end
  return true, "FX chain loaded"
end

-- ---------------------------------------------------------------------------
-- Command Handlers
-- ---------------------------------------------------------------------------
local function is_recording()
  local ps = reaper.GetPlayState()
  -- REAPER play state bitmask: 1 = playing, 2 = paused, 4 = recording
  return (math.floor(ps / 4) % 2) == 1
end

local function is_playing()
  local ps = reaper.GetPlayState()
  return (ps % 2) == 1
end

local function stop_silent(save_media)
  if is_recording() then
    -- 40667 = Stop (save all recorded media)
    -- 40668 = Stop (DELETE all recorded media)
    reaper.Main_OnCommand(save_media and 40667 or 40668, 0)
    return true
  elseif is_playing() then
    reaper.Main_OnCommand(1016, 0) -- Transport: Stop
  end
  return false
end

local function handle_command(cmd)
  local action = cmd.action
  if action == "ping" then
    return {
      ok = true,
      bridgeVersion = BRIDGE_VERSION,
      reaperVersion = reaper.GetAppVersion(),
      trackCount = reaper.CountTracks(0),
      playState = reaper.GetPlayState(),
      playrate = reaper.Master_GetPlayRate(0),
      repeatEnabled = (reaper.GetSetRepeat(-1) == 1),
      playPosition = (reaper.GetPlayState() > 0) and reaper.GetPlayPosition() or reaper.GetCursorPosition(),
    }
  end

  if action == "setup_session" then
    reaper.Undo_BeginBlock()
    reaper.PreventUIRefresh(1)

    local bpm = tonumber(cmd.bpm)
    if bpm and bpm >= 30 and bpm <= 300 then
      reaper.SetCurrentBPM(0, bpm, false)
    end

    -- Track 1: Backing Track (always disarmed)
    local backing = ensure_track(0, "Backing Track", "backing", "#2B7DE9")
    reaper.SetMediaTrackInfo_Value(backing, "I_RECARM", 0)
    reaper.SetMediaTrackInfo_Value(backing, "I_RECMON", 0)

    local audio_path = cmd.audioPath
    local imported = false
    local import_note = ""
    if type(audio_path) == "string" and audio_path ~= "" then
      if reaper.file_exists(audio_path) then
        local _, stored = reaper.GetSetMediaTrackInfo_String(backing, "P_EXT:CoverFlowAudioPath", "", false)
        local existing_path = stored or ""
        if existing_path ~= audio_path or reaper.CountTrackMediaItems(backing) == 0 then
          clear_backing_track_items(backing)
          select_only_track(backing)
          local offset = tonumber(cmd.audioOffsetSec) or 0
          reaper.SetEditCurPos(offset, false, false)
          reaper.InsertMedia(audio_path, 0)
          reaper.GetSetMediaTrackInfo_String(backing, "P_EXT:CoverFlowAudioPath", audio_path, true)
          imported = true
        else
          import_note = "audio already loaded"
        end
      else
        import_note = "audio file missing: " .. audio_path
      end
    end

    -- Track 2+: Configurable input track array (DI guitar + future channels)
    local inputs = cmd.inputTracks
    if type(inputs) ~= "table" or #inputs == 0 then
      inputs = {
        { id = "trk-guitar-1", name = "Guitar DI", inputChannel = 2, isStereo = false, arm = true, monitor = true, color = "#FF5A67" }
      }
    end
    for idx, cfg in ipairs(inputs) do
      local role = "input:" .. tostring(cfg.id or idx)
      local tr = ensure_track(idx, tostring(cfg.name or ("Input " .. idx)), role, cfg.color or "#FF5A67")
      configure_input_track(tr, cfg)
    end

    -- Time selection & start cursor
    local start_sec = tonumber(cmd.startSec) or 0
    local end_sec = tonumber(cmd.endSec) or 0
    if end_sec > start_sec then
      reaper.GetSet_LoopTimeRange(true, true, start_sec, end_sec, false)
    end
    reaper.SetEditCurPos(start_sec, true, false)

    -- Default preserve pitch ON for smooth speed practice
    ensure_preserve_pitch(true)

    reaper.TrackList_AdjustWindows(false)
    reaper.UpdateArrange()
    reaper.PreventUIRefresh(-1)
    reaper.Undo_EndBlock("CoverFlow: Setup Session", -1)

    return {
      ok = true,
      imported = imported,
      note = import_note,
      trackCount = reaper.CountTracks(0),
    }
  end

  if action == "arm_tracks" then
    reaper.Undo_BeginBlock()
    local inputs = cmd.inputTracks or {}
    for idx, cfg in ipairs(inputs) do
      local role = "input:" .. tostring(cfg.id or idx)
      local tr = ensure_track(idx, tostring(cfg.name or ("Input " .. idx)), role, cfg.color or "#FF5A67")
      configure_input_track(tr, cfg)
    end
    reaper.UpdateArrange()
    reaper.Undo_EndBlock("CoverFlow: Update Input Tracks", -1)
    return { ok = true }
  end

  if action == "set_time_selection" then
    local start_sec = tonumber(cmd.startSec) or 0
    local end_sec = tonumber(cmd.endSec) or 0
    if end_sec > start_sec then
      reaper.GetSet_LoopTimeRange(true, true, start_sec, end_sec, false)
    else
      reaper.GetSet_LoopTimeRange(true, true, 0, 0, false)
    end
    if cmd.moveCursor ~= false then
      reaper.SetEditCurPos(start_sec, true, false)
    end
    reaper.UpdateArrange()
    return { ok = true, startSec = start_sec, endSec = end_sec }
  end

  if action == "set_playrate" then
    local rate = tonumber(cmd.rate) or 1.0
    rate = math.max(0.5, math.min(1.5, rate))
    local preserve = (cmd.preservePitch ~= false)
    ensure_preserve_pitch(preserve)
    reaper.CSurf_OnPlayRateChange(rate)
    return { ok = true, playrate = reaper.Master_GetPlayRate(0) }
  end

  if action == "apply_fx_chain" then
    local input_tracks = get_input_tracks()
    if #input_tracks == 0 then
      return { ok = false, error = "No CoverFlow guitar input track found in REAPER." }
    end
    reaper.Undo_BeginBlock()
    reaper.PreventUIRefresh(1)
    local ok, msg = replace_track_fx_chain(input_tracks[1], tostring(cmd.filePath or ""))
    if ok then
      if cmd.presetId and cmd.presetId ~= "" then
        active_fx_preset_id = tostring(cmd.presetId)
      else
        active_fx_preset_id = nil
      end
    end
    reaper.PreventUIRefresh(-1)
    reaper.UpdateArrange()
    reaper.Undo_EndBlock("CoverFlow: Switch FX Chain", -1)
    return { ok = ok, error = ok and nil or msg, note = msg }
  end

  if action == "start_practice" then
    -- Practice / Loop mode: looped playback of selected range WITHOUT recording
    stop_silent(true)
    local start_sec = tonumber(cmd.startSec) or 0
    local end_sec = tonumber(cmd.endSec) or 0
    local enable_loop = (cmd.loop ~= false)

    reaper.Main_OnCommand(40252, 0) -- Record mode: normal
    if end_sec > start_sec then
      last_take_window.startSec = start_sec
      last_take_window.endSec = end_sec
      reaper.GetSet_LoopTimeRange(true, true, start_sec, end_sec, false)
    end
    reaper.GetSetRepeat(enable_loop and 1 or 0)
    reaper.SetEditCurPos(start_sec, true, false)
    reaper.Main_OnCommand(1007, 0) -- Transport: Play (no recording!)
    return { ok = true, playing = is_playing(), repeatEnabled = enable_loop }
  end

  if action == "start_record" then
    if is_recording() then
      reaper.Main_OnCommand(40667, 0)
    elseif is_playing() then
      reaper.Main_OnCommand(1016, 0)
    end

    local start_sec = tonumber(cmd.startSec)
    local end_sec = tonumber(cmd.endSec)
    local pre_roll_bars = tonumber(cmd.preRollBars) or 0
    local pre_roll_start_sec = tonumber(cmd.preRollStartSec)

    -- Disable repeat during strict single-take recording
    reaper.GetSetRepeat(0)

    if start_sec and end_sec and end_sec > start_sec then
      last_take_window.startSec = start_sec
      last_take_window.endSec = end_sec
      reaper.GetSet_LoopTimeRange(true, true, start_sec, end_sec, false)
    end

    if pre_roll_bars > 0 and start_sec and pre_roll_start_sec and pre_roll_start_sec < start_sec - 0.05 then
      -- Musical pre-roll: time-selection auto-punch!
      reaper.Main_OnCommand(40076, 0) -- Record: Set record mode to time selection auto-punch
      reaper.SetEditCurPos(math.max(0, pre_roll_start_sec), true, false)
    else
      -- Classic count-in: normal input recording from start_sec
      reaper.Main_OnCommand(40252, 0) -- Record: Set record mode to normal
      if start_sec then
        reaper.SetEditCurPos(start_sec, true, false)
      end
    end

    -- Snapshot items BEFORE recording begins so RESTART deletes only the fresh failed take
    snapshot_existing_items()
    reaper.Main_OnCommand(1013, 0) -- Transport: Record
    return {
      ok = true,
      startSec = start_sec or reaper.GetCursorPosition(),
      recording = is_recording(),
      autoPunch = (pre_roll_bars > 0),
    }
  end

  if action == "stop" then
    stop_silent(true)
    return { ok = true, position = reaper.GetCursorPosition() }
  end

  if action == "restart_take" then
    reaper.Undo_BeginBlock()
    reaper.PreventUIRefresh(1)

    local deleted = 0
    if stop_silent(false) then
      deleted = deleted + 1
    end

    local new_items = collect_new_items_on_input_tracks()
    for _, entry in ipairs(new_items) do
      if reaper.ValidatePtr2(0, entry.item, "MediaItem*") then
        reaper.DeleteTrackMediaItem(entry.track, entry.item)
        deleted = deleted + 1
      end
    end

    local start_sec = tonumber(cmd.startSec) or last_take_window.startSec or 0
    reaper.SetEditCurPos(start_sec, true, false)
    take_snapshot_guids = {}

    reaper.PreventUIRefresh(-1)
    reaper.UpdateArrange()
    reaper.Undo_EndBlock("CoverFlow: Restart Take (Clean Discard)", -1)

    return { ok = true, deletedItems = deleted, cursorSec = start_sec }
  end

  if action == "mark_take_done" then
    reaper.Undo_BeginBlock()
    stop_silent(true)

    local take_name = tostring(cmd.takeName or "CoverFlow Take")
    local new_items = collect_new_items_on_input_tracks()
    local renamed = 0
    for _, entry in ipairs(new_items) do
      local active_take = reaper.GetActiveTake(entry.item)
      if active_take then
        reaper.GetSetMediaItemTakeInfo_String(active_take, "P_NAME", take_name, true)
        renamed = renamed + 1
      end
    end
    take_snapshot_guids = {}

    local _, proj_path = reaper.EnumProjects(-1, "")
    local saved = false
    if proj_path and proj_path ~= "" then
      reaper.Main_SaveProject(0, false)
      saved = true
    end

    reaper.UpdateArrange()
    reaper.Undo_EndBlock("CoverFlow: Keep Take", -1)
    return { ok = true, keptItems = renamed, projectSaved = saved }
  end

  return { ok = false, error = "Unknown action: " .. tostring(action) }
end

-- ---------------------------------------------------------------------------
-- Telemetry & Defer Loop
-- ---------------------------------------------------------------------------
local function publish_telemetry()
  local now = reaper.time_precise()
  if (now - last_telemetry_time) < 0.08 then return end
  last_telemetry_time = now

  local peak_db = -60
  local input_tracks = get_input_tracks()
  if #input_tracks > 0 then
    local peak = reaper.Track_GetPeakInfo(input_tracks[1], 0)
    local peak_r = reaper.Track_GetPeakInfo(input_tracks[1], 1)
    local max_p = math.max(peak, peak_r)
    if max_p > 0.0001 then
      peak_db = 20 * math.log(max_p, 10)
    end
  end

  local play_state = reaper.GetPlayState()
  local pos = (play_state > 0) and reaper.GetPlayPosition() or reaper.GetCursorPosition()
  local payload = {
    bridgeVersion = BRIDGE_VERSION,
    heartbeat = now,
    playState = play_state,
    playPosition = pos,
    cursorPosition = reaper.GetCursorPosition(),
    guitarPeakDb = math.max(-60, math.min(6, peak_db)),
    trackCount = reaper.CountTracks(0),
    armedCount = #input_tracks,
    playrate = reaper.Master_GetPlayRate(0),
    repeatEnabled = (reaper.GetSetRepeat(-1) == 1),
    activeFxPresetId = active_fx_preset_id,
  }
  reaper.SetExtState(SECTION, "telemetry", json_encode(payload), false)
end

local INSTANCE_TOKEN = tostring(reaper.time_precise()) .. "-" .. tostring(math.random(100000, 999999))

local function main_loop()
  if reaper.GetExtState(SECTION, "instance_token") ~= INSTANCE_TOKEN then
    return
  end

  local raw_cmd = reaper.GetExtState(SECTION, "cmd")
  if raw_cmd and raw_cmd ~= "" then
    reaper.SetExtState(SECTION, "cmd", "", false)
    local cmd, decode_err = json_decode(raw_cmd)
    local resp
    if not cmd then
      resp = { ok = false, error = "JSON parse error: " .. tostring(decode_err) }
    else
      local ok, res = pcall(handle_command, cmd)
      if ok then
        resp = res
        resp.id = cmd.id
      else
        resp = { ok = false, id = cmd.id, error = "Lua error: " .. tostring(res) }
      end
    end
    reaper.SetExtState(SECTION, "ack", json_encode(resp), false)
  end

  publish_telemetry()
  reaper.defer(main_loop)
end

reaper.SetExtState(SECTION, "instance_token", INSTANCE_TOKEN, false)
reaper.SetExtState(SECTION, "heartbeat", tostring(reaper.time_precise()), false)
reaper.SetExtState(SECTION, "version", BRIDGE_VERSION, false)
if not _G.COVERFLOW_SILENT then
  reaper.ShowConsoleMsg("[CoverFlow Bridge v" .. BRIDGE_VERSION .. "] Ready — listening on ExtState('CoverFlow').\n")
end
main_loop()
