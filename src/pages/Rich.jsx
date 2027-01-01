// @ts-check
// `code`, [REVIEW], [VERIFY] and [ASSUMPTION ...] markers get their own styling so drafts stand out.
/** @param {{ text: string }} props */
export default function Rich({ text }) {
  return text.split(/(`[^`]+`|\[REVIEW[^\]]*\]|\[VERIFY[^\]]*\]|\[ASSUMPTION[^\]]*\])/).map((part, i) => {
    if (part.startsWith('`')) return <code key={i}>{part.slice(1, -1)}</code>
    if (part.startsWith('[')) return <mark key={i}>{part}</mark>
    return part
  })
}
