/**
 * Gửi form của site lên CÙNG backend với dự án taxieakar (cùng chủ) -> mail báo về chung 1 hộp
 * thư (NOTIFY_EMAIL trong taxieakar/gas/Code.js) và lưu chung Sheet Bookings/Contacts.
 *
 *   - Form "Gửi thông tin" (.contact__form: Họ tên, SĐT, Email, Địa chỉ, Nội dung)
 *       -> formType "contact".
 *   - Widget "Đặt xe nhanh" (#quickBookingForm: điểm đón / điểm đến / thời gian)
 *       -> bấm "ĐẶT XE NGAY" mở popup hỏi Họ tên + SĐT -> formType "booking".
 *
 * Trước đây 2 form này POST về "/send-form-contact" của web gốc - site tĩnh không có route đó
 * nên mọi đơn đều mất.
 *
 * Backend taxieakar chỉ nhận đúng các field nó biết (name, phone, address / pickup, dropoff,
 * pickup_time), nên:
 *   - Tên khách được gắn thêm hậu tố SITE_TAG để chủ xe biết đơn đến từ web nào (hiện luôn ở
 *     tiêu đề mail).
 *   - Email + Nội dung của form liên hệ được gộp vào field "address".
 *
 * ⚠️ Content-Type BẮT BUỘC là "text/plain;charset=utf-8" (simple request, không preflight) -
 * Apps Script không xử lý được OPTIONS. Đổi sang application/json là lỗi CORS ngay.
 */
(function () {
  'use strict';

  // PHẢI giống ENDPOINT trong taxieakar/html/forms.js. Redeploy GAS ra URL mới thì sửa cả 2.
  var ENDPOINT =
    'https://script.google.com/macros/s/AKfycbzwzz_Iqlxki0UAy6MI5FEE2AIVyR3ccKNru5Kw1BSQQrs3Tv0-aew9IY2Py6wN6sg6pA/exec';

  var SITE_TAG = 'taxieakar.cloud';
  var HOTLINE = '0846.713.714';

  // ------------------------------------------------------------ tiện ích

  /** Slug trang gửi form - phải là key có trong SOURCE_LABELS của taxieakar/gas/Code.js. */
  function currentSource() {
    var p = location.pathname.replace(/\.html$/, '');
    if (p === '/' || p === '/index') return 'trang-chu';
    if (p === '/lien-he') return 'lien-he';
    if (p.indexOf('/tin-tuc') === 0 || p.indexOf('/danh-') === 0) return 'tin-tuc';
    return 'khac';
  }

  function isValidPhone(raw) {
    var d = String(raw || '').replace(/[^\d+]/g, '');
    return /^(0\d{9}|\+84\d{9}|84\d{9})$/.test(d);
  }

  function tagName(name) {
    return name + ' [' + SITE_TAG + ']';
  }

  function notify(message, type) {
    if (typeof window.alertShow === 'function') {
      try { window.alertShow(message, type === 'error' ? 'error' : 'success'); return; } catch (e) {}
    }
    showToast(message, type);
  }

  /** Dự phòng khi plugin thông báo của theme không có. Không dùng alert() vì chặn trang. */
  function showToast(message, type) {
    var el = document.createElement('div');
    el.className = 'tf-toast tf-toast--' + (type === 'error' ? 'error' : 'success');
    el.setAttribute('role', 'status');
    el.textContent = message;
    document.body.appendChild(el);
    window.setTimeout(function () { el.classList.add('is-in'); }, 10);
    window.setTimeout(function () {
      el.classList.remove('is-in');
      window.setTimeout(function () { el.remove(); }, 300);
    }, 4500);
  }

  function loading(on) {
    if (typeof window.loadingBox === 'function') {
      try { window.loadingBox(on ? 'open' : 'close'); } catch (e) {}
    }
  }

  function send(payload) {
    payload.source = currentSource();
    payload._hp = '';
    return fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    })
      .then(function (res) { return res.json(); })
      .catch(function () {
        return { ok: false, error: 'Không gửi được, quý khách vui lòng gọi hotline ' + HOTLINE + '.' };
      });
  }

  function setBusy(btn, busy) {
    if (!btn) return;
    btn.disabled = busy;
    btn.style.opacity = busy ? '0.6' : '';
    btn.style.pointerEvents = busy ? 'none' : '';
  }

  // ------------------------------------------------------------ form "Gửi thông tin"

  function fieldError(form, id, show) {
    var input = form.querySelector('#' + id);
    if (!input) return;
    var err = input.parentNode.querySelector('.label-error');
    input.style.borderColor = show ? '#e53935' : '';
    if (err) err.style.display = show ? 'block' : 'none';
  }

  function onContactClick(e) {
    var btn = e.target.closest('.contact__btn');
    if (!btn) return;
    var form = btn.closest('.contact__form');
    if (!form) return;
    e.preventDefault();
    // Chặn handler cũ trong general.min.js (POST /send-form-contact) chạy song song.
    e.stopImmediatePropagation();

    function v(id) {
      var el = form.querySelector('#' + id);
      return el ? String(el.value || '').trim() : '';
    }
    var name = v('name');
    var phone = v('phone');
    fieldError(form, 'name', !name);
    fieldError(form, 'phone', !isValidPhone(phone));
    if (!name) { notify('Quý khách vui lòng nhập họ và tên.', 'error'); return; }
    if (!isValidPhone(phone)) { notify('Số điện thoại chưa đúng, quý khách vui lòng kiểm tra lại.', 'error'); return; }

    var extra = [];
    if (v('address')) extra.push(v('address'));
    if (v('email')) extra.push('Email: ' + v('email'));
    if (v('content')) extra.push('Nội dung: ' + v('content'));

    setBusy(btn, true);
    loading(true);
    send({ formType: 'contact', name: tagName(name), phone: phone, address: extra.join(' | ') })
      .then(function (res) {
        if (res && res.ok) {
          Array.prototype.forEach.call(form.querySelectorAll('input, textarea'), function (el) { el.value = ''; });
          notify('Đã gửi thông tin! Taxi Điện Eakar sẽ gọi lại cho quý khách sớm nhất.', 'success');
        } else {
          notify((res && res.error) || 'Có lỗi xảy ra, quý khách vui lòng thử lại.', 'error');
        }
      })
      .finally(function () {
        loading(false);
        setBusy(btn, false);
      });
  }

  // ------------------------------------------------------------ popup đặt xe nhanh

  var overlay = null;
  var widget = null;

  function buildModal() {
    if (overlay) return overlay;
    overlay = document.createElement('div');
    overlay.className = 'tf-overlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'tfTitle');
    overlay.innerHTML =
      '<form class="tf-modal" novalidate>' +
      '<button type="button" class="tf-close" aria-label="Đóng">' +
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
      '</button>' +
      '<h3 class="tf-title" id="tfTitle">Xác nhận đặt xe</h3>' +
      '<p class="tf-sub">Để lại họ tên và số điện thoại, tổng đài sẽ gọi lại xác nhận chuyến đi ngay.</p>' +
      '<div class="tf-trip"></div>' +
      '<label class="tf-label" for="tf-name">Họ và tên</label>' +
      '<input class="tf-input" type="text" id="tf-name" name="name" placeholder="Nhập họ và tên" autocomplete="name">' +
      '<label class="tf-label" for="tf-phone">Số điện thoại</label>' +
      '<input class="tf-input" type="tel" id="tf-phone" name="phone" placeholder="Nhập số điện thoại" autocomplete="tel" inputmode="tel">' +
      '<p class="tf-error" role="alert" hidden></p>' +
      '<button type="submit" class="tf-submit">XÁC NHẬN ĐẶT XE</button>' +
      '</form>';
    document.body.appendChild(overlay);
    overlay.querySelector('.tf-close').addEventListener('click', closeModal);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) closeModal(); });
    overlay.querySelector('form').addEventListener('submit', onBookingConfirm);
    return overlay;
  }

  function setModalError(msg) {
    var el = overlay.querySelector('.tf-error');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function formatTime(raw) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(raw || '');
    return m ? m[4] + ':' + m[5] + ' ngày ' + m[3] + '/' + m[2] + '/' + m[1] : 'Ngay bây giờ';
  }

  function openModal(form) {
    widget = form;
    var el = buildModal();
    var f = form.elements;
    el.querySelector('.tf-trip').textContent =
      f.pickup.value.trim() + ' → ' + f.dropoff.value.trim() + ' · ' + formatTime(f.pickup_time.value);
    setModalError('');
    el.hidden = false;
    el.querySelector('#tf-name').focus();
  }

  function closeModal() {
    if (overlay) overlay.hidden = true;
  }

  function onBookingConfirm(e) {
    e.preventDefault();
    var form = e.currentTarget;
    var name = form.elements.name.value.trim();
    var phone = form.elements.phone.value.trim();
    if (!name) { setModalError('Quý khách vui lòng nhập họ tên để tổng đài gọi lại xác nhận.'); return; }
    if (!isValidPhone(phone)) { setModalError('Số điện thoại chưa đúng, quý khách vui lòng kiểm tra lại.'); return; }
    setModalError('');

    var btn = form.querySelector('.tf-submit');
    var w = widget.elements;
    setBusy(btn, true);
    btn.textContent = 'ĐANG GỬI...';
    send({
      formType: 'booking',
      name: tagName(name),
      phone: phone,
      pickup: w.pickup.value.trim(),
      dropoff: w.dropoff.value.trim(),
      pickup_time: w.pickup_time.value,
    })
      .then(function (res) {
        if (res && res.ok) {
          form.reset();
          widget.reset();
          closeModal();
          notify('Đã nhận yêu cầu đặt xe! Tổng đài sẽ gọi lại xác nhận trong ít phút.', 'success');
        } else {
          setModalError((res && res.error) || 'Có lỗi xảy ra, quý khách vui lòng thử lại.');
        }
      })
      .finally(function () {
        setBusy(btn, false);
        btn.textContent = 'XÁC NHẬN ĐẶT XE';
      });
  }

  function wireQuickBooking() {
    var form = document.getElementById('quickBookingForm');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = true;
      [form.elements.pickup, form.elements.dropoff].forEach(function (el) {
        var bad = !el.value.trim();
        el.classList.toggle('is-invalid', bad);
        if (bad && ok) el.focus();
        if (bad) ok = false;
      });
      if (ok) openModal(form);
    });
    form.addEventListener('input', function (e) {
      if (e.target.classList) e.target.classList.remove('is-invalid');
    });
  }

  // ------------------------------------------------------------ CSS popup + toast

  function injectCss() {
    var css =
      '.tf-overlay{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.55)}' +
      '.tf-overlay[hidden]{display:none}' +
      '.tf-modal{position:relative;width:100%;max-width:420px;background:#fff;border-radius:16px;padding:28px 24px 24px;box-shadow:0 20px 50px rgba(0,0,0,.25);font-family:inherit}' +
      '.tf-close{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;background:transparent;color:#666;cursor:pointer;display:flex;align-items:center;justify-content:center;border-radius:50%}' +
      '.tf-close:hover{background:#f2f2f2}' +
      '.tf-title{margin:0 0 6px;font-size:1.25rem;font-weight:800;color:#1a202c}' +
      '.tf-sub{margin:0 0 12px;font-size:.88rem;color:#666;line-height:1.5}' +
      '.tf-trip{margin:0 0 14px;padding:10px 12px;border-radius:10px;background:#eef5fd;color:#0261c6;font-size:.85rem;font-weight:600;line-height:1.45}' +
      '.tf-label{display:block;margin:10px 0 5px;font-size:.85rem;font-weight:700;color:#1a1a1a}' +
      '.tf-input{width:100%;box-sizing:border-box;border:1px solid #ddd;border-radius:8px;padding:.65rem .8rem;font-size:.95rem;font-family:inherit}' +
      '.tf-input:focus{outline:none;border-color:#0261c6}' +
      '.tf-error{margin:10px 0 0;color:#e53935;font-size:.85rem}' +
      '.tf-error[hidden]{display:none}' +
      '.tf-submit{margin-top:16px;width:100%;border:0;border-radius:9999px;padding:.8rem 1rem;background:#0261c6;color:#fff;font-weight:800;font-size:.95rem;font-family:inherit;cursor:pointer}' +
      '.tf-submit:hover{background:#014a99}' +
      '.tf-toast{position:fixed;top:20px;right:20px;z-index:100000;max-width:min(360px,calc(100vw - 40px));padding:12px 16px;border-radius:10px;color:#fff;font-size:.9rem;line-height:1.45;box-shadow:0 8px 24px rgba(0,0,0,.2);opacity:0;transform:translateY(-8px);transition:opacity .25s,transform .25s}' +
      '.tf-toast.is-in{opacity:1;transform:none}' +
      '.tf-toast--success{background:#1f9d55}' +
      '.tf-toast--error{background:#e53935}';
    var style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && overlay && !overlay.hidden) closeModal();
  });

  function init() {
    injectCss();
    // Capture phase trên document: chạy TRƯỚC handler delegate của jQuery gắn trên body.
    document.addEventListener('click', onContactClick, true);
    wireQuickBooking();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
