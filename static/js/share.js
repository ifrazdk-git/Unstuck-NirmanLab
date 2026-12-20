(() => {
  const dialog = document.querySelector('#share-dialog');
  const openButton = document.querySelector('#share-open');
  openButton.addEventListener('click', () => dialog.showModal());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  window.addEventListener('popstate', () => { if (dialog.open) dialog.close(); });
})();
