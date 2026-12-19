onmessage = async ({ data: { id, url, width, height } }) => {
  try {
    const response = await fetch(url)
    if (!response.ok) throw Error(response.status)
    const bitmap = await createImageBitmap(await response.blob(), { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' })
    postMessage({ id, bitmap }, [bitmap])
  } catch { postMessage({ id }) }
}
