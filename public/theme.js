// Applies the saved theme before first paint (no light/dark flash).
// A separate file because the Content-Security-Policy allows no inline scripts.
try {
  var t = localStorage.getItem('tutorweek:theme') || localStorage.getItem('teacher-space:theme')
  if (t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)) document.documentElement.classList.add('dark')
} catch {
  // storage unavailable: keep the light theme
}
