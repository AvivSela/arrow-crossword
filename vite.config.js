import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import siteMeta from './scripts/siteMetaPlugin.js'

export default defineConfig({
  plugins: [react(), siteMeta()],
  server: { host: true },
  test: {
    // Unit tests live next to the code; e2e/ is Playwright's.
    include: ['src/**/*.test.{js,jsx}'],
    coverage: {
      provider: 'v8',
      // The pure modules and the session, likes, players and pinch-zoom hooks; other UI is covered by component and e2e tests. Floors are the reached numbers rounded down (see docs/guides/testing.md).
      include: [
        'src/validateBoard.js',
        'src/boardRender.js',
        'src/pictureCheck.js',
        'src/boardDrafts.js',
        'src/ipuz.js',
        'src/boardSql.js',
        'src/clueBankRules.js',
        'src/sectionColor.js',
        'src/supabaseErrors.js',
        'src/cx.js',
        'src/cursorMoves.js',
        'src/wordEntry.js',
        'src/solverView.js',
        'src/writeQueue.js',
        'src/writeSettle.js',
        'src/writeReads.js',
        'src/solverState.js',
        'src/sessionWriter.js',
        'src/writerRounds.js',
        'src/writerRefresh.js',
        'src/flashKeys.js',
        'src/writerTimers.js',
        'src/writerDisposal.js',
        'src/writerStamp.js',
        'src/writerTransport.js',
        'src/writerState.js',
        'src/useSessionState.js',
        'src/useLikes.js',
        'src/usePlayers.js',
        'src/usePinchZoom.js',
        'src/components/gridText.js',
        'src/pages/author/draftState.js',
        'src/pages/author/draftAutosave.js',
        'src/pages/author/boardEdits.js',
        'src/pages/author/cellClick.js',
        'src/pages/author/clueCommit.js',
        'src/pages/author/clueFormState.js',
        'src/pages/author/editorKeys.js',
      ],
      reporter: ['text'],
      thresholds: { statements: 100, branches: 96, functions: 100, lines: 100 },
    },
  },
})
