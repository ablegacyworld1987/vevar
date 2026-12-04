// Opens the payer's UPI app. Everything comes from the part of the link after '#', which browsers never send to a server.
;(function () {
  // A second link opened in the same tab only changes the '#' part, which does not reload the page by itself.
  addEventListener('hashchange', function () { location.reload() })
  var T = {
    en: { title: 'Payment request', to: 'to {name}', pay: 'Pay with a UPI app', copy: 'Copy', copied: 'Copied', help: 'Opens Google Pay, PhonePe, Paytm, BHIM or any UPI app. If nothing opens (for example on iPhone), copy the UPI ID and pay in your app.', bad: 'This payment link is incomplete. Ask the sender to send it again.', foot: 'Sent with Vevar. This page stores nothing.' },
    hi: { title: 'पेमेंट का अनुरोध', to: '{name} को', pay: 'UPI ऐप से पेमेंट करें', copy: 'कॉपी', copied: 'कॉपी हो गया', help: 'Google Pay, PhonePe, Paytm, BHIM या कोई भी UPI ऐप खुलेगा। अगर कुछ न खुले (जैसे iPhone पर), तो UPI ID कॉपी करके अपने ऐप में पेमेंट करें।', bad: 'यह पेमेंट लिंक अधूरा है। भेजने वाले से दोबारा भेजने को कहें।', foot: 'Vevar से भेजा गया। यह पेज कुछ सेव नहीं करता।' },
    gu: { title: 'પેમેન્ટની વિનંતી', to: '{name}ને', pay: 'UPI ઍપથી પેમેન્ટ કરો', copy: 'કૉપિ', copied: 'કૉપિ થયું', help: 'Google Pay, PhonePe, Paytm, BHIM કે કોઈ પણ UPI ઍપ ખુલશે. જો કંઈ ન ખુલે (જેમ કે iPhone પર), તો UPI ID કૉપિ કરીને તમારી ઍપમાં પેમેન્ટ કરો.', bad: 'આ પેમેન્ટ લિંક અધૂરી છે. મોકલનારને ફરી મોકલવા કહો.', foot: 'Vevar થી મોકલેલ. આ પેજ કંઈ સેવ કરતું નથી.' },
  }
  var q = new URLSearchParams(location.hash.slice(1))
  var lang = T[q.get('l')] ? q.get('l') : 'en'
  var s = T[lang]
  document.documentElement.lang = lang
  var $ = function (id) { return document.getElementById(id) }
  var pa = (q.get('pa') || '').trim()
  var pn = (q.get('pn') || '').trim().slice(0, 60)
  var am = q.get('am') || ''
  $('foot').textContent = s.foot
  var validId = /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/.test(pa)
  var validAm = /^\d{1,7}(\.\d{1,2})?$/.test(am) && Number(am) > 0
  if (!validId) { $('help').textContent = s.bad; return }
  var params = 'pa=' + encodeURIComponent(pa) + (pn ? '&pn=' + encodeURIComponent(pn) : '') + (validAm ? '&am=' + Number(am).toFixed(2) : '') + '&cu=INR&tn=' + encodeURIComponent('Vevar')
  $('ok').hidden = false
  $('title').textContent = s.title
  $('amount').textContent = validAm ? '₹' + Number(am).toLocaleString('en-IN', { maximumFractionDigits: 2 }) : ''
  $('to').textContent = s.to.replace('{name}', pn || pa)
  var pay = $('pay')
  pay.href = 'upi://pay?' + params
  pay.textContent = s.pay
  pay.hidden = false
  $('upi').textContent = pa
  $('idrow').hidden = false
  var copy = $('copy')
  copy.textContent = s.copy
  copy.onclick = function () {
    var done = function () { copy.textContent = s.copied }
    if (navigator.clipboard) navigator.clipboard.writeText(pa).then(done, function () {})
  }
  $('help').textContent = s.help
  document.title = s.pay
})()
