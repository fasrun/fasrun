export async function readLogo(file: File) {
  if ((file.type ? file.type !== 'image/png' : !/\.png$/i.test(file.name)) || file.size > 128 * 1024)
    throw Error('请上传 128 KB 以内的 PNG 图片');
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(Error('读取图片失败，请重新选择'));
    reader.onerror = () => reject(Error('读取图片失败，请重新选择'));
    reader.readAsDataURL(file);
  });
  const base64 = url.slice(url.indexOf(',') + 1);
  if (!base64.startsWith('iVBORw0KGgo')) throw Error('无法识别 PNG 图片，请重新选择');
  const image = new Image();
  image.src = 'data:image/png;base64,' + base64;
  await image.decode().catch(() => {
    throw Error('无法识别 PNG 图片，请重新选择');
  });
  if (image.naturalWidth > 2048 || image.naturalHeight > 2048) throw Error('图片宽高不能超过 2048 像素');
  return base64;
}
