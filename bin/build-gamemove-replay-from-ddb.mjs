#!/usr/bin/env node
/**
 * Build abstractplay-gamemove-replay JSON from prod DynamoDB (no Cognito).
 *
 *   set AWS_PROFILE=AbstractPlayProd
 *   set AWS_DEFAULT_REGION=us-east-1
 *   node bin/build-gamemove-replay-from-ddb.mjs \
 *     --slug akimbo-ca3a57d \
 *     --meta-game akimbo --cbits 1 \
 *     --game-id d4774ae1-2a6e-4968-9324-03f09cc7e211 \
 *     --view-as 6b518a3f-7f63-47b8-b92b-a04792fba8e7 \
 *     --tip-move 80
 */
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontRoot = path.resolve(__dirname, "..");

function parseArgs(argv) {
  const opts = {
    slug: "",
    gameId: "",
    metaGame: "",
    cbits: 1,
    viewAs: "",
    tipMove: 0,
    table: "abstract-play-prod",
    out: "",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--slug") opts.slug = argv[++i];
    else if (a === "--game-id") opts.gameId = argv[++i];
    else if (a === "--meta-game") opts.metaGame = argv[++i];
    else if (a === "--cbits") opts.cbits = Number(argv[++i]);
    else if (a === "--view-as") opts.viewAs = argv[++i];
    else if (a === "--tip-move") opts.tipMove = Number(argv[++i]);
    else if (a === "--table") opts.table = argv[++i];
    else if (a === "--out") opts.out = argv[++i];
  }
  return opts;
}

function readJsonFile(p) {
  const raw = fs.readFileSync(p, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw);
}

function unmarshallValue(v) {
  if (v.S != null) return v.S;
  if (v.N != null) return Number(v.N);
  if (v.BOOL != null) return v.BOOL;
  if (v.NULL) return null;
  if (v.M) {
    const o = {};
    for (const [k, val] of Object.entries(v.M)) o[k] = unmarshallValue(val);
    return o;
  }
  if (v.L) return v.L.map(unmarshallValue);
  if (v.SS) return v.SS;
  if (v.NS) return v.NS.map(Number);
  return v;
}

function unmarshallItem(item) {
  const o = {};
  for (const [k, v] of Object.entries(item)) o[k] = unmarshallValue(v);
  return o;
}

function parseTreeField(tree) {
  if (tree == null) return [];
  if (typeof tree === "string") return JSON.parse(tree);
  if (Array.isArray(tree)) return tree;
  if (tree.children) return tree.children;
  return [tree];
}

function gameRowToBundleGame(row) {
  const players = row.players ?? [];
  return {
    id: row.id ?? row.gameId,
    metaGame: row.metaGame,
    state:
      typeof row.state === "string" ? row.state : JSON.stringify(row.state),
    numPlayers: row.numPlayers ?? players.length,
    simultaneous: Boolean(row.simultaneous),
    toMove: row.toMove ?? "",
    rated: Boolean(row.rated),
    noExplore: Boolean(row.noExplore),
    players,
    selectedVariants: row.selectedVariants ?? row.variants ?? [],
    gameOver: Boolean(row.gameOver),
    winner: row.winner ?? [],
    numMoves: row.numMoves,
    lastMoveTime: row.lastMoveTime,
  };
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.slug || !opts.gameId || !opts.metaGame || !opts.viewAs) {
  console.error(
    "Required: --slug --game-id --meta-game --view-as (optional: --tip-move, --cbits, --table, --out)",
  );
  process.exit(1);
}

const profile = process.env.AWS_PROFILE ?? "AbstractPlayProd";
const region = process.env.AWS_DEFAULT_REGION ?? "us-east-1";
const awsBase = `aws dynamodb --region ${region} --profile ${profile}`;
const scratch = path.join(frontRoot, "bin/out");
fs.mkdirSync(scratch, { recursive: true });

function awsWithFiles(args, outFile) {
  const out = execSync(`${awsBase} ${args} --output json`, {
    encoding: "utf8",
    env: process.env,
    stdio: ["pipe", "pipe", "pipe"],
  });
  fs.writeFileSync(outFile, out);
  return readJsonFile(outFile);
}

const gameKeyPath = path.join(scratch, "ddb-capture-game-key.json");
fs.writeFileSync(
  gameKeyPath,
  JSON.stringify({
    pk: { S: "GAME" },
    sk: { S: `${opts.metaGame}#${opts.cbits}#${opts.gameId}` },
  }),
);
const gameResp = awsWithFiles(
  `get-item --table-name ${opts.table} --key file://${gameKeyPath.replace(/\\/g, "/")}`,
  path.join(scratch, "ddb-capture-game-item.json"),
);
if (!gameResp.Item) {
  console.error("GAME row missing");
  process.exit(1);
}
const gameRow = unmarshallItem(gameResp.Item);

const exploreValsPath = path.join(scratch, "ddb-capture-explore-vals.json");
fs.writeFileSync(
  exploreValsPath,
  JSON.stringify({
    ":pk": { S: `GAMEEXPLORATION#${opts.gameId}` },
    ":sk": { S: `${opts.viewAs}#` },
  }),
);
const exploreResp = awsWithFiles(
  `query --table-name ${opts.table} --key-condition-expression "pk = :pk AND begins_with(sk, :sk)" --expression-attribute-values file://${exploreValsPath.replace(/\\/g, "/")}`,
  path.join(scratch, "ddb-capture-exploration-items.json"),
);
const privateExploration = (exploreResp.Items ?? []).map(unmarshallItem);

let explorationRows = [];
if (opts.tipMove > 0) {
  const tipRow = privateExploration.find((r) => r.move === opts.tipMove);
  if (tipRow) {
    explorationRows = [
      { move: tipRow.move, tree: parseTreeField(tipRow.tree) },
    ];
  }
}

const bundle = {
  format: "abstractplay-gamemove-replay",
  version: 1,
  capturedAt: new Date().toISOString(),
  route: {
    metaGame: opts.metaGame,
    cbits: opts.cbits,
    gameID: opts.gameId,
  },
  viewAs: {
    playerId: opts.viewAs,
    settings: { all: { exploration: 1 } },
  },
  game: gameRowToBundleGame(gameRow),
  watchCount: gameRow.watchCount ?? 0,
  comments: gameRow.comments ?? [],
  explorationRows,
  privateExploration,
};

const outPath =
  opts.out ||
  path.join(
    frontRoot,
    "src/lib/GameMove/fixtures/replays",
    `${opts.slug}.json`,
  );
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(bundle, null, 2) + "\n");
console.log(`Wrote ${outPath} (${privateExploration.length} exploration rows)`);