// 워커 안에서 언어 데이터 요청을 가로채 내장된 데이터로 응답한다(네트워크 사용 안 함).
(function () {
  const originalFetch = self.fetch;
  self.fetch = function (url) {
    const m = String(url).match(/offline-lang\/(\w+)\.traineddata/);
    if (m && self.__LANG[m[1]]) {
      const s = atob(self.__LANG[m[1]]);
      const a = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
      return Promise.resolve(new Response(a));
    }
    return originalFetch.apply(this, arguments);
  };
})();
