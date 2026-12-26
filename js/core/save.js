// Save a file to the viewer's computer. Inside claude.ai the page frame blocks <a download>, so the "downloads" capability asks
// the viewer to save; anywhere else a normal download. Returns 'saved' | 'declined' | 'failed'.
export async function saveFile(filename, blob) {
  const dl = window.claude?.use ? await window.claude.use('downloads').catch(() => null) : null;
  if (dl) { try { await dl.save({ filename, data: blob }); return 'saved'; } catch (e) { return e?.code === 'declined' ? 'declined' : 'failed'; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'saved';
}
