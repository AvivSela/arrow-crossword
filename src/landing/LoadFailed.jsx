// @ts-check
// A list that failed to load, in place of the list. Retry reloads the page.
/** @param {{ message: import('react').ReactNode, retry: string }} props */
export default function LoadFailed({ message, retry }) {
  return (
    <p role="alert">
      {message}{' '}
      <button type="button" className="lp-link-btn" onClick={() => window.location.reload()}>
        {retry}
      </button>
    </p>
  )
}
