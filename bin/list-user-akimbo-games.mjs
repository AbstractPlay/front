#!/usr/bin/env node
/**
 * List a user's Akimbo games from prod DDB (AbstractPlayProd).
 */
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const frontRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const userId = process.argv[2] ?? "6b518a3f-7f63-47b8-b92b-a04792fba8e7";
const profile = process.env.AWS_PROFILE ?? "AbstractPlayProd";
const region = process.env.AWS_DEFAULT_REGION ?? "us-east-1";
const scratch = path.join(frontRoot, "bin/out");
fs.mkdirSync(scratch, { recursive: true });

const valsPath = path.join(scratch, "ddb-usergame-query.json");
fs.writeFileSync(
  valsPath,
  JSON.stringify({ ":pk": { S: `USERGAME#${userId}` } }),
);

const aws = `aws dynamodb --region ${region} --profile ${profile}`;
const outQuery = path.join(scratch, "ddb-usergame-query-out.json");

function awsToFile(args, dest) {
  const cmd = `chcp 65001 >nul & ${aws} ${args} --output json > "${dest}"`;
  execSync(cmd, {
    encoding: "utf8",
    env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    shell: true,
    stdio: ["pipe", "pipe", "pipe"],
  });
  return fs.readFileSync(dest, "utf8").replace(/^\uFEFF/, "");
}

const raw = awsToFile(
  `query --table-name abstract-play-prod --key-condition-expression "pk = :pk" --expression-attribute-values file://${valsPath.replace(/\\/g, "/")}`,
  outQuery,
);

function unmarshallValue(v) {
  if (v.S != null) return v.S;
  if (v.N != null) return Number(v.N);
  if (v.BOOL != null) return v.BOOL;
  return v;
}

const query = JSON.parse(raw);
const { Items = [] } = query;
console.error(`USERGAME rows: ${Items.length}`);

const results = [];
for (const item of Items) {
  const sk = unmarshallValue(item.sk);
  const gameSk = sk.includes("#") ? sk : `akimbo#1#${sk}`;
  if (!gameSk.startsWith("akimbo#")) continue;
  const keyPath = path.join(scratch, "ddb-one-game-key.json");
  fs.writeFileSync(
    keyPath,
    JSON.stringify({
      pk: { S: "GAME" },
      sk: { S: gameSk },
    }),
  );
  const outItem = path.join(scratch, "ddb-one-game-item.json");
  const itemRaw = awsToFile(
    `get-item --table-name abstract-play-prod --projection-expression "metaGame,numMoves,gameOver" --key file://${keyPath.replace(/\\/g, "/")}`,
    outItem,
  ).trim();
  if (!itemRaw) continue;
  const { Item } = JSON.parse(itemRaw);
  if (!Item) continue;
  const row = {};
  for (const [k, v] of Object.entries(Item)) row[k] = unmarshallValue(v);
  const names = (row.players ?? []).map((p) => p.name).join(" vs ");
  const id = gameSk.split("#").pop();
  results.push({
    id,
    numMoves: row.numMoves,
    gameOver: row.gameOver,
    players: names,
    lastMove: row.lastMove,
  });
}

results.sort((a, b) => (b.numMoves ?? 0) - (a.numMoves ?? 0));
for (const r of results) {
  console.log(`${r.id} moves=${r.numMoves} gameOver=${r.gameOver}`);
}
console.log(`(${results.length} akimbo games for ${userId})`);