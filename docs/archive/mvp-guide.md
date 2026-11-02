# Arrow Crossword MVP — Step-by-Step Guide
> **Status:** archived. The MVP build order is finished; kept for history. Current design: `docs/specs/`.

2026-09-21 · @Someone

Builds a single shared board (clue "red" → answer APPLE, 6 cells) from a completely empty starting point, using Supabase (Postgres + Realtime) and React, ending with two browser tabs solving the same board live.

## 1. Prerequisites

Install or create these before starting — nothing else is assumed:

- [ ] A free [Supabase](https://supabase.com) account
- [ ] A free [Vercel](https://vercel.com) account (for deployment)
- [ ] [Node.js](https://nodejs.org) (LTS version) installed locally
- [ ] A code editor (e.g. VS Code)
- [ ] Git installed, and a GitHub account (Vercel deploys from a repo)

## 2. Create the Supabase project and tables

1. In the Supabase dashboard, click **New project**. Choose a name (e.g. `arrow-crossword`), set a database password, pick a region, and wait for provisioning (\~2 minutes).
2. Go to **Integrations → Data API** and copy the **Project URL**. Then go to **Settings → API Keys** and copy the **publishable key** (older projects may still label this **anon public**) — you'll need both in step 4. Supabase moved these out of the old "Project Settings → API" page in 2026, so look under Integrations and Settings → API Keys separately.
3. Open the **SQL Editor** and run:

```sql
create table boards (
  id text primary key,
  title text not null,
  status text not null default 'published',
  rows int not null,
  cols int not null,
  cells jsonb not null,
  placements jsonb not null
);

alter table boards enable row level security;

create policy "Anyone can read published boards"
  on boards for select
  using (status = 'published');

create table solver_sessions (
  id uuid primary key default gen_random_uuid(),
  board_id text references boards(id),
  filled_cells jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

alter table solver_sessions enable row level security;

create policy "Anon can read solver sessions"
  on solver_sessions for select
  using (true);

create policy "Anon can create solver sessions"
  on solver_sessions for insert
  with check (true);

create policy "Anon can update solver sessions"
  on solver_sessions for update
  using (true)
  with check (true);

alter publication supabase_realtime add table solver_sessions;
```

For the MVP, `placements` (and the resolved clue/answer) are embedded directly as `jsonb` on `boards` rather than split into separate `clue_bank` / `placements` tables — that split matters once you're authoring many boards, not for proving realtime sync on one.

## 3. Seed the board data

Back in the SQL Editor, insert the one MVP board — clue cell at `(0,0)`, answer path across `(0,1)`–`(0,5)` spelling APPLE:

```sql
insert into boards (id, title, status, rows, cols, cells, placements)
values (
  'board-1',
  'MVP Test Board',
  'published',
  1, 6,
  '[[{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"},{"role":"open"}]]',
  '[{"id":"p1","clueCellPos":{"r":0,"c":0},"path":[{"r":0,"c":1},{"r":0,"c":2},{"r":0,"c":3},{"r":0,"c":4},{"r":0,"c":5}],"snapshot":{"clue":"red","answer":"APPLE","length":5}}]'
);
```

Run a quick `select * from boards;` to confirm the row landed.

## 4. Scaffold the React frontend

In a terminal, in an empty folder:

```bash
npm create vite@latest arrow-crossword-mvp -- --template react
cd arrow-crossword-mvp
npm install
npm install @supabase/supabase-js
```

Create `src/supabaseClient.js`:

```js
import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  'YOUR_SUPABASE_PROJECT_URL',
  'YOUR_SUPABASE_ANON_KEY'
)
```

Paste in the URL and anon key from step 2. Run `npm run dev` to confirm the default Vite page loads at `localhost:5173` before moving on.

## 5. Render the 6-cell board

Replace `src/App.jsx` with a version that loads `board-1` and lays out the 6 cells — cell 0 as the clue tile, cells 1–5 as letter inputs:

```jsx
import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

export default function App() {
  const [board, setBoard] = useState(null)
  const [letters, setLetters] = useState(['', '', '', '', ''])

  useEffect(() => {
    supabase.from('boards').select('*').eq('id', 'board-1').single()
      .then(({ data }) => setBoard(data))
  }, [])

  if (!board) return <p>Loading…</p>

  const placement = board.placements[0]

  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <div style={{ width: 40, height: 40, background: '#333', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {placement.snapshot.clue} →
      </div>
      {letters.map((val, i) => (
        <input
          key={i}
          value={val}
          maxLength={1}
          style={{ width: 40, height: 40, textAlign: 'center', fontSize: 20 }}
          onChange={() => {}}
        />
      ))}
    </div>
  )
}
```

At this point the grid renders but does nothing on typing yet — that's step 6.

## 6. Wire up Supabase Realtime

One shared `solver_sessions` row holds `filled_cells` (e.g. `{"1":"A","2":"P"}`, keyed by cell index). Every typed letter writes to that row; a Realtime subscription pushes the update to every open tab.

Update `App.jsx`:

```jsx
import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

const SESSION_ID = 'shared-session-1' // one fixed row for the MVP

export default function App() {
  const [board, setBoard] = useState(null)
  const [filled, setFilled] = useState({})

  useEffect(() => {
    supabase.from('boards').select('*').eq('id', 'board-1').single()
      .then(({ data }) => setBoard(data))

    supabase.from('solver_sessions').upsert({ id: SESSION_ID, board_id: 'board-1', filled_cells: {} }, { onConflict: 'id' })
      .then(() => {})

    const channel = supabase
      .channel('board-1-sync')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'solver_sessions', filter: `id=eq.${SESSION_ID}` },
        (payload) => setFilled(payload.new.filled_cells))
      .subscribe()

    return () => supabase.removeChannel(channel)
  }, [])

  if (!board) return <p>Loading…</p>

  const placement = board.placements[0]

  const handleChange = async (i, value) => {
    const next = { ...filled, [i]: value.toUpperCase() }
    setFilled(next)
    await supabase.from('solver_sessions').update({ filled_cells: next }).eq('id', SESSION_ID)
  }

  return (
    <div style={{ display: 'flex', gap: 8 }}>
      <div style={{ width: 40, height: 40, background: '#333', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {placement.snapshot.clue} →
      </div>
      {[0, 1, 2, 3, 4].map((i) => (
        <input
          key={i}
          value={filled[i] || ''}
          maxLength={1}
          style={{ width: 40, height: 40, textAlign: 'center', fontSize: 20 }}
          onChange={(e) => handleChange(i, e.target.value)}
        />
      ))}
    </div>
  )
}
```

Row Level Security and the `anon` policies for `boards` and `solver_sessions` were already created in step 2's SQL, so there's nothing further to set up here for the MVP.

## 7. Add the correctness check

Compare each filled letter against `placement.snapshot.answer` by index, and color the cell:

```jsx
const expected = placement.snapshot.answer.split('')

// inside the render, replacing the plain <input>:
{[0, 1, 2, 3, 4].map((i) => {
  const val = filled[i] || ''
  const isCorrect = val === expected[i]
  return (
    <input
      key={i}
      value={val}
      maxLength={1}
      style={{
        width: 40, height: 40, textAlign: 'center', fontSize: 20,
        background: val ? (isCorrect ? '#c8f7c5' : '#f7c5c5') : '#fff'
      }}
      onChange={(e) => handleChange(i, e.target.value)}
    />
  )
})}
```

All five cells correct means the board is solved — for the MVP a simple `filled[0]==='A' && filled[1]==='P' && ...` check (or comparing the joined string to `placement.snapshot.answer`) is enough to show a "Solved!" message; no need to persist that state anywhere yet.

## 8. Deploy and test with two tabs

1. Push the project to a new GitHub repo:

```bash
git init
git add .
git commit -m "Arrow crossword MVP"
gh repo create arrow-crossword-mvp --public --source=. --push
```

2. In Vercel, click **Add New → Project**, import that repo, and deploy (defaults work for a Vite app).
3. Open the deployed URL in two separate browser windows side by side.
4. Type a letter into a cell in one window; confirm it appears in the other window within a second or two.
5. Fill in `APPLE` across both windows (from either or both) and confirm all five cells turn green and stay in sync.

That confirms the core multiplayer loop — shared board state, realtime sync, and answer checking — all working end to end before any authoring UI, auth, or multi-board support is built.
