// اختيار صنف بالبحث، يستخدم في التشغيلات والتسوية وأوامر الشراء
const ProductPicker = {
  html: function (id, label, placeholder) {
    return (
      '<div class="field" style="position:relative"><span>' +
      Ui.esc(label || 'الصنف') +
      '</span><input type="text" id="' +
      id +
      '-input" placeholder="' +
      Ui.esc(placeholder || 'ابحث بالاسم أو الباركود') +
      '" autocomplete="off"><input type="hidden" id="' +
      id +
      '-value"><div class="picker-results" id="' +
      id +
      '-results" hidden></div></div>'
    );
  },

  bind: function (id, onSelect) {
    const input = document.getElementById(id + '-input');
    const hidden = document.getElementById(id + '-value');
    const results = document.getElementById(id + '-results');
    if (!input || !results) return;

    function close() {
      results.hidden = true;
      results.innerHTML = '';
    }

    async function search(term) {
      try {
        const data = await Api.get('/api/products?search=' + encodeURIComponent(term) + '&per_page=8');
        if (data.items.length === 0) {
          results.innerHTML = '<div class="picker-row muted">لا توجد نتائج</div>';
          results.hidden = false;
          return;
        }
        let html = '';
        for (const product of data.items) {
          html =
            html +
            '<button type="button" class="picker-row" data-pick="' +
            product.id +
            '"><span class="grow">' +
            Ui.esc(product.name) +
            '</span><span class="muted small">' +
            Ui.number(product.stock) +
            ' — ' +
            Ui.money(product.price) +
            '</span></button>';
        }
        results.innerHTML = html;
        results.hidden = false;
      } catch (error) {
        close();
      }
    }

    input.addEventListener(
      'input',
      Ui.debounce(function () {
        search(input.value.trim());
      }, 250)
    );

    results.addEventListener('click', async function (event) {
      const button = event.target.closest('[data-pick]');
      if (!button) return;
      const id2 = Number(button.dataset.pick);
      try {
        const data = await Api.get('/api/products/' + id2);
        hidden.value = String(id2);
        input.value = data.product.name;
        close();
        if (onSelect) onSelect(data.product);
      } catch (error) {
        Ui.error(error);
      }
    });

    input.addEventListener('keydown', async function (event) {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      try {
        const data = await Api.get('/api/products/barcode/' + encodeURIComponent(input.value.trim()));
        hidden.value = String(data.product.id);
        input.value = data.product.name;
        close();
        if (onSelect) onSelect(data.product);
      } catch (error) {
        Ui.error(error);
      }
    });

    document.addEventListener('click', function (event) {
      if (!event.target.closest('#' + id + '-input') && !event.target.closest('#' + id + '-results')) close();
    });
  }
};

window.ProductPicker = ProductPicker;
