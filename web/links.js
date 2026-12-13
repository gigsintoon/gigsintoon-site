// Links page: label the first button with today's date and how much is on today's page.
(async () => {
  const M = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const d = new Date(), day = d.getDate(), m = d.getMonth() + 1;
  const ord = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
  const a = document.getElementById('lToday');
  a.href = `/?date=${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  a.textContent = `🎵 On this day – ${ord(day)} ${M[m - 1]}`;
  try {
    const r = await fetch(`/api/onthisday?month=${m}&day=${day}`).then(x => x.json());
    const n = (r.releases || []).length, g = (r.gigs || []).length;
    const bits = [n && `${n} release${n === 1 ? '' : 's'}`, g && `${g} gig memor${g === 1 ? 'y' : 'ies'}`].filter(Boolean);
    if (bits.length) a.insertAdjacentHTML('beforeend', `<small>${bits.join(' and ')} today</small>`);
  } catch (e) { /* the button still works without the count */ }
})();
