import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { folderQueue, listFolderVideos, naturalCompare } from '../electron/lib/folders.mjs';
import { RecentStore } from '../electron/lib/recents.mjs';

test('natural ordering keeps episode numbers in series order', () => {
  assert.deepEqual(
    ['episode 10.mkv', 'episode 2.mkv', 'episode 1.mkv'].sort(naturalCompare),
    ['episode 1.mkv', 'episode 2.mkv', 'episode 10.mkv'],
  );
});

test('folder list filters non-video files and builds a queue', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-folders-'));
  try {
    for (const name of ['episode 10.mp4', 'episode 2.mkv', 'notes.txt', 'subtitle.srt']) {
      fs.writeFileSync(path.join(dir, name), '');
    }
    fs.mkdirSync(path.join(dir, 'nested'));
    const files = listFolderVideos(dir);
    assert.deepEqual(files.map((file) => file.name), ['episode 2.mkv', 'episode 10.mp4']);
    const queue = folderQueue(files[1].path);
    assert.equal(queue.files.length, 2);
    assert.equal(queue.index, 1);
    assert.equal(queue.dir, dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('recents migrate old file entries into one folder card', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-recents-'));
  const file = path.join(dir, 'recent.json');
  try {
    fs.writeFileSync(path.join(dir, 'episode 1.mp4'), '');
    fs.writeFileSync(path.join(dir, 'episode 2.mp4'), '');
    const old = [
      {
        path: path.join(dir, 'episode 2.mp4'),
        name: 'episode 2.mp4',
        id: 'second',
        duration: 10,
        width: 640,
        height: 360,
        size: 2,
        lastOpened: 2,
      },
      {
        path: path.join(dir, 'episode 1.mp4'),
        name: 'episode 1.mp4',
        id: 'first',
        duration: 10,
        width: 640,
        height: 360,
        size: 1,
        lastOpened: 1,
      },
    ];
    fs.writeFileSync(file, JSON.stringify(old));
    const store = new RecentStore(file);
    const items = store.list();
    assert.equal(items.length, 1);
    assert.equal(items[0].folderName, path.basename(dir));
    assert.equal(items[0].count, 2);
    assert.equal(items[0].name, 'episode 2.mp4');
    assert.equal(items[0].id, 'second');
    store.remove(items[0].dir);
    assert.equal(store.list().length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
