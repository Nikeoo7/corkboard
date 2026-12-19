/** Gives the person a file to save, made from text. Nothing is sent anywhere. */
export function downloadText(fileName: string, mimeType: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${mimeType};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before the temporary address is dropped.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
