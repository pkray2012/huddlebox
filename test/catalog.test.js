// Every game in the menu has the files and settings the hub needs (docs/GAMES.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const GAMES = new URL('../public/games/', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, GAMES), 'utf8'));
const listed = read('index.json');

test('every game folder is in the menu once', () => {
  const folders = readdirSync(GAMES).filter((name) => existsSync(new URL(`${name}/game.json`, GAMES)));
  assert.deepEqual([...listed].sort(), folders.sort());
});

for (const id of listed) {
  test(`${id}/game.json is complete`, () => {
    const game = read(`${id}/game.json`);
    assert.equal(game.id, id);
    for (const key of ['title', 'tagline', 'color', 'card']) assert.ok(game[key], `needs "${key}"`);
    assert.ok(game.minPlayers >= 1 && game.minPlayers <= game.maxPlayers && game.maxPlayers <= 8, 'players must be within 1 to 8');
    assert.ok(['landscape', 'portrait', 'any'].includes(game.orientation), 'orientation');
    for (const file of [game.card, game.cover, game.tv || 'tv.html', game.phone || 'phone.html']) {
      if (file) assert.ok(existsSync(new URL(`${id}/${file}`, GAMES)), `${file} is missing`);
    }
  });
}
