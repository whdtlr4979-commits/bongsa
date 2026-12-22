/**
 * 원본 쪽 그림들을 인쇄용으로 펼쳐 브라우저 인쇄 창을 연다.
 * 인쇄 창에서 「PDF로 저장」을 고르면 PDF로도 남길 수 있다.
 * 인쇄할 때는 #print-root만 보이고(styles.css의 @media print), 창을 닫으면(afterprint) 치운다.
 */
export async function printImages(blobs: Blob[], title: string): Promise<void> {
  document.getElementById('print-root')?.dispatchEvent(new Event('cleanup'));
  const root = document.createElement('div');
  root.id = 'print-root';
  root.setAttribute('aria-hidden', 'true');
  const urls = blobs.map((b) => URL.createObjectURL(b));
  const imgs = urls.map((url) => {
    const page = document.createElement('div');
    page.className = 'print-page';
    const img = document.createElement('img');
    img.src = url;
    img.alt = '';
    page.append(img);
    root.append(page);
    return img;
  });
  document.body.append(root);
  const oldTitle = document.title;
  const cleanup = () => {
    window.removeEventListener('afterprint', cleanup);
    root.remove();
    urls.forEach((u) => URL.revokeObjectURL(u));
    document.title = oldTitle;
  };
  root.addEventListener('cleanup', cleanup, { once: true });
  try {
    await Promise.all(imgs.map((i) => i.decode()));
  } catch (e) {
    cleanup();
    throw e;
  }
  // 「PDF로 저장」의 기본 파일 이름이 문서 제목을 따른다
  document.title = title;
  window.addEventListener('afterprint', cleanup);
  window.print();
}
