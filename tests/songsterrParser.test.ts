import { describe, expect, it } from 'vitest';
import {
  extractYouTubeVideoId,
  normalizeSongsterrTrack,
  parseSongsterrUrl,
  parseSongsterrVideoPoints,
} from '../shared/songsterrParser';

describe('songsterrParser', () => {
  it('parses valid Songsterr URLs and bare numeric IDs', () => {
    expect(parseSongsterrUrl('https://www.songsterr.com/a/wsa/metallica-master-of-puppets-tab-s455118')).toMatchObject({
      songId: 455118,
    });
    expect(parseSongsterrUrl('https://songsterr.com/a/wsa/nirvana-smells-like-teen-spirit-tab-s269t2')).toMatchObject({
      songId: 269,
      trackIndex: 2,
    });
    expect(parseSongsterrUrl('https://www.songsterr.com/a/wa/song?id=12345&track=1')).toMatchObject({
      songId: 12345,
      trackIndex: 1,
    });
    expect(parseSongsterrUrl('98765')).toMatchObject({ songId: 98765 });
  });

  it('rejects broken or non-Songsterr URLs', () => {
    expect(parseSongsterrUrl('')).toBeNull();
    expect(parseSongsterrUrl('not a url')).toBeNull();
    expect(parseSongsterrUrl('https://youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseSongsterrUrl('https://www.songsterr.com/a/wsa/no-id-here')).toBeNull();
  });

  it('extracts YouTube video IDs cleanly', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=aqz-KE-bpKQ')).toBe('aqz-KE-bpKQ');
    expect(extractYouTubeVideoId('https://youtu.be/aqz-KE-bpKQ?t=12')).toBe('aqz-KE-bpKQ');
    expect(extractYouTubeVideoId('aqz-KE-bpKQ')).toBe('aqz-KE-bpKQ');
    expect(extractYouTubeVideoId('invalid')).toBeNull();
  });

  it('normalizes Songsterr track JSON with chords, techniques, and tuning', () => {
    const track = normalizeSongsterrTrack(
      {
        tuning: [64, 59, 55, 50, 45, 40],
        measures: [
          {
            signature: [4, 4],
            tempo: 132,
            marker: { text: 'Main Riff' },
            voices: [
              {
                beats: [
                  { duration: [1, 8], chord: { text: 'Em' }, notes: [{ string: 5, fret: 0 }] },
                  { duration: [1, 8], notes: [{ string: 5, fret: 3, hp: true }] },
                  { duration: [1, 4], notes: [{ string: 4, fret: 2, vibrato: true }] },
                ],
              },
            ],
          },
        ],
      },
      { name: 'Lead Guitar', instrument: 'Electric Guitar', partId: 0 }
    );

    expect(track.tuning).toEqual(['E', 'A', 'D', 'G', 'B', 'E']);
    expect(track.measures).toHaveLength(1);
    expect(track.measures[0].section).toBe('Main Riff');
    expect(track.measures[0].chord).toBe('Em');
    expect(track.measures[0].bpm).toBe(132);
    expect(track.measures[0].beats[1].notes[0].techniques).toContain('h');
    expect(track.measures[0].beats[2].notes[0].techniques).toContain('v');
  });

  it('extracts YouTube link and sync points from video-points response', () => {
    const vp = parseSongsterrVideoPoints([
      { videoId: 'short000001', points: [0] },
      { videoId: 'aqz-KE-bpKQ', points: [0.5, 2.5, 4.5, 6.5] },
    ]);
    expect(vp.youtubeVideoId).toBe('aqz-KE-bpKQ');
    expect(vp.youtubeUrl).toBe('https://www.youtube.com/watch?v=aqz-KE-bpKQ');
    expect(vp.syncPoints).toHaveLength(4);
    expect(vp.syncPoints[2]).toEqual({ bar: 3, timeSec: 4.5 });
  });
});
