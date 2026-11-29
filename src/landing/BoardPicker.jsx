import BoardList from './BoardList'

export default function BoardPicker({ t }) {
  return (
    <section id="boards" className="lp-section" aria-labelledby="picker-title">
      <h2 id="picker-title" className="lp-h2">
        {t.picker.title}
      </h2>
      <BoardList p={t.picker} />
    </section>
  )
}
