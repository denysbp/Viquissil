// One consistent field-level error treatment across reservations and professional applications.
(() => {
  function clear(node) {
    if (!node) return;
    node.classList?.remove('field-invalid');
    node.removeAttribute?.('aria-invalid');
    const label = node.closest?.('label');
    label?.classList.remove('field-invalid');
    label?.querySelector('.field-error-message')?.remove();
    node.querySelectorAll?.('[aria-invalid="true"]').forEach(clear);
  }
  function mark(node, message = 'Preenche este campo para continuar.') {
    if (!node) return;
    node.classList?.add('field-invalid');
    if (node.matches?.('input,select,textarea')) {
      node.setAttribute('aria-invalid', 'true');
      const label = node.closest('label');
      if (label) {
        label.classList.add('field-invalid');
        if (!label.querySelector('.field-error-message')) {
          const text = document.createElement('small');
          text.className = 'field-error-message';
          text.textContent = message;
          label.append(text);
        }
      }
    }
  }
  function reveal(node) {
    node?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    if (node?.matches?.('input,select,textarea,button')) node.focus?.();
  }
  window.VQFeedback = { mark, clear, reveal };
  window.addEventListener(
    'invalid',
    (e) => {
      mark(e.target, e.target.validationMessage || 'Preenche este campo para continuar.');
    },
    true,
  );
  for (const type of ['input', 'change'])
    window.addEventListener(
      type,
      (e) => {
        if (!e.target.matches?.('input,select,textarea')) return;
        if (e.target.validity?.valid) clear(e.target);
      },
      true,
    );
})();
