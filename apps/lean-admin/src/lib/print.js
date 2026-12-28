export async function openPrint(title, onLeave) {
  await Promise.allSettled([...document.querySelectorAll('.print-doc img')].map((img) => img.decode()))
  const pageTitle = document.title
  document.title = title
  window.print()
  const once = new AbortController()
  const leave = () => {
    once.abort()
    document.title = pageTitle
    onLeave()
  }
  for (const event of ['pointerdown', 'keydown']) window.addEventListener(event, leave, { capture: true, signal: once.signal })
}
