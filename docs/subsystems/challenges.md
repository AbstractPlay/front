# Challenges

Standing challenges let players post open invitations for a specific meta-game. Routes: `/challenges` (site-wide) and `/challenges/:metaGame` (single game).

In the site-wide list, the game name links to the game page (`/games/:metaGame`) so players browsing challenges can read about a game. That page's **Challenges** tab lists the same per-game challenges.

## Key files

| File | Role |
|------|------|
| [`StandingChallenges.js`](../src/components/StandingChallenges.js) | Standing challenge list and actions |
| [`StandingChallengeModal.js`](../src/components/StandingChallengeModal.js) | Create/edit modal (also used from dashboard) |
| [`Me/StandingChallengeTable.js`](../src/components/Me/StandingChallengeTable.js) | User's standing challenges on dashboard |

## Data loading

Open query `standing_challenges` with `metaGame` parameter returns active challenges. Authenticated actions (create, accept, cancel) use auth queries via `callAuthApi`.

The **New challenge** modal (`NewChallengeModal`) calls auth `open_challenge_counts` when a game and player count are selected; a dismissible banner at the top links to `/challenges/:metaGame` when joinable challenges exist.

## Dashboard integration

The `me` query returns the user's standing challenges. The dashboard table links to game pages when a challenge is accepted and a game is created.

Backend semantics: [Challenges](/backend/subsystems/challenges/).

## Related

- [Dashboard](/front/subsystems/dashboard/)
- [Explore](/front/subsystems/explore/)
