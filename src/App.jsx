import { Route, Routes } from 'react-router-dom'
import HomePage from './pages/HomePage'
import BoardLandingPage from './pages/BoardLandingPage'
import SessionPage from './SessionPage'
import { NotFound } from './pages/Message'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/b/:boardId" element={<BoardLandingPage />} />
      <Route path="/b/:boardId/s/:sessionId" element={<SessionPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  )
}
