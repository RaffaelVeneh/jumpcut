import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { folderQueue, listFolderMedia, naturalCompare } from '../electron/lib/folders.mjs';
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
    for (const name of ['episode 10.mp4', 'episode 2.mkv', 'bonus.mp3', 'notes.txt', 'subtitle.srt']) {
      fs.writeFileSync(path.join(dir, name), '');
    }
    fs.mkdirSync(path.join(dir, 'nested'));
    const files = listFolderMedia(dir);
    assert.deepEqual(files.map((file) => file.name), ['bonus.mp3', 'episode 2.mkv', 'episode 10.mp4']);
    const queue = folderQueue(files[1].path);
    assert.equal(queue.files.length, 3);
    assert.equal(queue.index, 1);
    assert.equal(queue.dir, dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('recents migrate old file entries and refresh folder details asynchronously', async () => {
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
    const first = store.list();
    assert.equal(first.files.length, 2);
    assert.equal(first.folders.length, 1);
    assert.equal(first.folders[0].folderName, path.basename(dir));
    assert.equal(first.folders[0].name, 'episode 2.mp4');
    assert.equal(first.folders[0].id, 'second');
    // Startup must not scan the folder; the cached card is available immediately.
    assert.equal(first.folders[0].count, 0);
    await store.refresh();
    const refreshed = store.list();
    assert.equal(refreshed.folders[0].count, 2);
    assert.equal(refreshed.folders[0].name, 'episode 2.mp4');
    assert.equal(refreshed.folders[0].id, 'second');

    store.removeFolder(first.folders[0].dir);
    const afterFolderRemove = store.list();
    assert.equal(afterFolderRemove.folders.length, 0);
    assert.equal(afterFolderRemove.files.length, 2);

    store.clearFiles();
    assert.equal(store.list().files.length, 0);
    assert.equal(store.list().folders.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('file history and folder history add independently', () => {
  const one = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-recents-a-'));
  const two = fs.mkdtempSync(path.join(os.tmpdir(), 'jumpcut-recents-b-'));
  const storeFile = path.join(one, 'recent.json');
  try {
    for (const name of ['episode 1.mp4', 'episode 2.mp4']) {
      fs.writeFileSync(path.join(one, name), '');
    }
    fs.writeFileSync(path.join(two, 'movie.mp4'), '');
    const store = new RecentStore(storeFile);
    store.add(
      { path: path.join(one, 'episode 2.mp4'), name: 'episode 2.mp4', id: 'e2', duration: 10, width: 640, height: 360, size: 2 },
      { dir: one, files: listFolderMedia(one), index: 1 },
    );
    store.add(
      { path: path.join(two, 'movie.mp4'), name: 'movie.mp4', id: 'm', duration: 20, width: 640, height: 360, size: 3 },
      { dir: two, files: listFolderMedia(two), index: 0 },
    );
    const current = store.list();
    assert.equal(current.files.length, 2);
    assert.equal(current.folders.length, 2);
    assert.deepEqual(current.files.map((item) => item.name), ['movie.mp4', 'episode 2.mp4']);
    store.removeFile(path.join(two, 'movie.mp4'));
    const afterFileRemove = store.list();
    assert.deepEqual(afterFileRemove.files.map((item) => item.name), ['episode 2.mp4']);
    assert.equal(afterFileRemove.folders.length, 2);
    store.clearFolders();
    const afterFolderClear = store.list();
    assert.equal(afterFolderClear.folders.length, 0);
    assert.equal(afterFolderClear.files.length, 1);
  } finally {
    fs.rmSync(one, { recursive: true, force: true });
    fs.rmSync(two, { recursive: true, force: true });
  }
});
