// طبقة الاتصال بالخادم
const Api = {
  request: async function (method, path, body) {
    const options = { method: method, headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin' };
    if (body !== undefined) options.body = JSON.stringify(body);
    let response = null;
    try {
      response = await fetch(path, options);
    } catch (error) {
      throw new Error('تعذر الاتصال بالخادم، تحقق من الشبكة');
    }
    const raw = await response.text();
    let data = null;
    if (raw !== '') {
      try {
        data = JSON.parse(raw);
      } catch (error) {
        data = null;
      }
    }
    if (!response.ok) {
      if (response.status === 401 && path.indexOf('/api/auth/login') < 0) {
        if (window.App && window.App.showLogin) window.App.showLogin('انتهت الجلسة، سجّل الدخول من جديد');
      }
      const message = data && data.error ? data.error : 'تعذر تنفيذ الطلب';
      throw new Error(message);
    }
    return data;
  },
  get: function (path) {
    return Api.request('GET', path);
  },
  post: function (path, body) {
    return Api.request('POST', path, body);
  },
  put: function (path, body) {
    return Api.request('PUT', path, body);
  },
  del: function (path) {
    return Api.request('DELETE', path);
  }
};

window.Api = Api;
