// The customer inbox (messages page): conversations, replies, internal notes and assignment.
// Loaded after js/dashboard.js and uses its helpers (escapeHtml, ICONS, askConfirm, openModal...).
// The server side is api/_lib/messaging. It only shows for businesses with messaging switched on.
//
// The page asks the server for changes every few seconds while it's visible. Nothing here is
// the source of truth: every answer from the server replaces what's on screen.
(function () {
  const LIST_POLL_MS = 6000;
  const CHAT_POLL_MS = 4000;
  const BADGE_POLL_MS = 60000;
  const PAGE_STEP = 50;

  const $ = id => document.getElementById(id);
  const timeFmt = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });
  const shortDayFmt = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' });

  const STATUS_TEXT = {
    queued: 'בשליחה…', sending: 'בשליחה…', sent: 'נשלחה', delivered: 'נמסרה', read: 'נקראה',
    failed: 'לא נשלחה', unconfirmed: 'לא ברור אם נשלחה'
  };
  const ERROR_TEXT = {
    rejected: 'הפלטפורמה דחתה את ההודעה',
    temporary: 'הפלטפורמה לא הגיבה אחרי כמה ניסיונות',
    window_closed: 'עבר הזמן המותר למענה',
    account_access: 'הערוץ איבד גישה',
    account_paused: 'הערוץ מושהה'
  };
  const PROBLEM_TEXT = {
    window_closed: 'עברו 24 שעות מההודעה האחרונה של הלקוח, ולכן אי אפשר לענות כאן עד שיכתוב שוב.',
    account_paused: 'הערוץ מושהה כי איבד גישה. צריך לחבר אותו מחדש כדי לענות.',
    conversation_closed: 'השיחה סגורה. פתחו אותה מחדש כדי לענות.',
    cannot_reply: 'אי אפשר לענות בערוץ הזה.'
  };
  const EMPTY_TEXT = {
    open: 'אין שיחות פתוחות.', mine: 'אין שיחות שמשויכות אליכם.',
    unassigned: 'כל השיחות הפתוחות משויכות.', closed: 'אין שיחות סגורות.'
  };

  let enabled = false;
  let myId = null;
  let filter = 'open';
  let limit = PAGE_STEP;
  let conversations = [];
  let openId = null;     // the conversation on screen
  let chat = null;       // its latest state from the server
  let listRequest = 0;   // a slow answer must not replace a newer one
  let chatRequest = 0;
  let listTimer = null;
  let chatTimer = null;
  let badgeTimer = null;
  let shown = {};        // what each part last drew, so an unchanged answer redraws nothing
  // Unsent text per conversation. The id stays with the text until it's sent, so sending again
  // after a lost connection can't create a second message.
  const drafts = new Map();

  function draftFor(id) {
    if (!drafts.has(id)) drafts.set(id, { reply: '', note: '', replyId: null, noteId: null });
    return drafts.get(id);
  }

  class ApiError extends Error {
    constructor(status, body) {
      super(`Request failed (${status})`);
      this.status = status;
      this.reason = body && body.reason;
    }
  }

  async function api(path, { method = 'GET', body } = {}) {
    const res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, data);
    return data;
  }

  // Replaces an element's content only when it changed. Keeps the keyboard focus where it was.
  function draw(id, html) {
    if (shown[id] === html) return false;
    shown[id] = html;
    const el = $(id);
    const focused = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    el.innerHTML = html;
    if (focused) [...el.querySelectorAll('[data-key]')].find(node => node.dataset.key === focused)?.focus();
    return true;
  }

  const customerName = c => c.customerName || c.customerPhone || 'לקוח ללא שם';

  function shortTime(iso) {
    const date = new Date(iso);
    return date.toDateString() === new Date().toDateString() ? timeFmt.format(date) : shortDayFmt.format(date);
  }

  // ---------- List ----------
  function renderList() {
    draw('inboxList', conversations.map(c => {
      const waiting = c.waitingCount > 0; // customer messages since our last reply
      const preview = c.lastMessageType === 'unsupported' ? 'הודעה שלא ניתן להציג' : c.lastMessage || '';
      return `
        <button type="button" class="inbox-row${waiting ? ' is-waiting' : ''}" data-id="${escapeHtml(c.id)}" data-key="${escapeHtml(c.id)}"${c.id === openId ? ' aria-current="true"' : ''}>
          <span class="inbox-row-main">
            <strong dir="auto">${escapeHtml(customerName(c))}</strong>
            <span class="inbox-row-text">${c.lastMessageDirection === 'out' ? 'נענה: ' : ''}<bdi>${escapeHtml(preview.slice(0, 140))}</bdi></span>
            <span class="inbox-row-who">${c.assigneeName ? escapeHtml(c.assigneeName) : 'לא משויך'}</span>
          </span>
          <span class="inbox-row-end">
            <time datetime="${escapeHtml(c.lastMessageAt)}">${shortTime(c.lastMessageAt)}</time>
            ${waiting ? `<span class="inbox-count" title="הודעות שמחכות למענה">${c.waitingCount > 99 ? '99+' : c.waitingCount}</span>` : ''}
          </span>
        </button>`;
    }).join(''));
  }

  function setListStatus(text) {
    $('inboxStatus').textContent = text;
    $('inboxStatus').hidden = !text;
  }

  function setBadge(count) {
    const badge = $('messagesNavBadge');
    badge.textContent = count > 99 ? '99+' : count;
    badge.hidden = !count;
    document.dispatchEvent(new CustomEvent('inbox:waiting', { detail: count })); // the home page's board
    $('messagesNavBtn').setAttribute('aria-label', count ? `הודעות, ${count} ממתינות למענה` : 'הודעות');
  }

  async function loadList() {
    const request = ++listRequest;
    const q = $('inboxSearch').value.trim();
    try {
      const data = await api(`/api/conversations?${new URLSearchParams({ filter, limit, q })}`);
      if (request !== listRequest) return;
      conversations = data.conversations;
      renderList();
      setBadge(data.waiting);
      $('inboxMore').hidden = !data.hasMore;
      setListStatus(conversations.length ? '' : q ? 'לא נמצאו תוצאות.' : EMPTY_TEXT[filter]);
    } catch (e) {
      if (request !== listRequest) return;
      console.error('Could not load conversations:', e);
      setListStatus('לא ניתן היה לעדכן את השיחות. ננסה שוב בעוד רגע.');
    }
  }

  // ---------- Conversation ----------
  function renderMessage(m) {
    const out = m.direction === 'out';
    const problem = m.status === 'failed' || m.status === 'unconfirmed';
    const reason = m.status === 'failed' && ERROR_TEXT[m.errorCode] ? `: ${ERROR_TEXT[m.errorCode]}` : '';
    return `
      <article class="chat-msg ${out ? 'chat-msg-out' : 'chat-msg-in'}${problem ? ' has-problem' : ''}" data-message-id="${escapeHtml(m.id)}">
        <p dir="auto">${m.type === 'unsupported' ? '<em>הלקוח שלח משהו שלא ניתן להציג כאן.</em>' : escapeHtml(m.body)}</p>
        <footer>
          ${out && m.authorName ? `<span>${escapeHtml(m.authorName)}</span>` : ''}
          <time datetime="${escapeHtml(m.at)}">${timeFmt.format(new Date(m.at))}</time>
          ${out ? `<span class="chat-msg-status">${STATUS_TEXT[m.status] || ''}${reason}</span>` : ''}
          ${problem ? `<button type="button" class="link-btn" data-action="resend" data-key="resend-${escapeHtml(m.id)}">שליחה חוזרת</button>` : ''}
        </footer>
      </article>`;
  }

  function renderNote(n) {
    return `
      <article class="chat-note" data-note-id="${escapeHtml(n.id)}">
        <strong>הערה פנימית</strong>
        <p dir="auto">${escapeHtml(n.body)}</p>
        <footer>
          <span>${escapeHtml(n.authorName || 'משתמש שהוסר')}</span>
          <time datetime="${escapeHtml(n.at)}">${timeFmt.format(new Date(n.at))}</time>
          ${n.canDelete ? `<button type="button" class="link-btn" data-action="delete-note" data-key="note-${escapeHtml(n.id)}">מחיקה</button>` : ''}
        </footer>
      </article>`;
  }

  function renderEvent(e) {
    const actor = escapeHtml(e.actorName || 'משתמש שהוסר');
    const text = e.kind === 'closed' ? `השיחה נסגרה על ידי ${actor}`
      : e.kind === 'reopened' ? `השיחה נפתחה מחדש על ידי ${actor}`
        : e.assigneeName ? `השיחה שויכה אל ${escapeHtml(e.assigneeName)}${e.assigneeName === e.actorName ? '' : ` על ידי ${actor}`}`
          : `השיוך הוסר על ידי ${actor}`;
    return `<p class="chat-event">${text} · ${timeFmt.format(new Date(e.at))}</p>`;
  }

  function renderTimeline() {
    const items = [
      ...chat.messages.map(m => ({ at: m.at, html: renderMessage(m) })),
      ...chat.notes.map(n => ({ at: n.at, html: renderNote(n) })),
      ...chat.events.map(e => ({ at: e.at, html: renderEvent(e) }))
    ].sort((a, b) => new Date(a.at) - new Date(b.at));
    let day = '';
    const html = items.map(item => {
      const itemDay = dayFmt.format(new Date(item.at));
      const divider = itemDay === day ? '' : `<p class="chat-day">${itemDay}</p>`;
      day = itemDay;
      return divider + item.html;
    }).join('');
    // Follow the conversation, unless someone scrolled up to read.
    const log = $('chatLog');
    const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    if (draw('chatLog', html) && atEnd) log.scrollTop = log.scrollHeight;
  }

  function windowText(c) {
    if (!c.canReply || !c.replyWindowEndsAt) return '';
    const minutes = Math.floor((new Date(c.replyWindowEndsAt) - Date.now()) / 60000);
    if (minutes < 1) return 'הזמן למענה עומד להסתיים';
    if (minutes < 60) return `נותרו ${minutes} דק׳ למענה`;
    const hours = Math.floor(minutes / 60);
    return hours === 1 ? 'נותרה שעה למענה' : hours === 2 ? 'נותרו שעתיים למענה' : `נותרו ${hours} שעות למענה`;
  }

  function renderChat() {
    const c = chat.conversation;
    $('chatName').textContent = customerName(c);
    $('chatMeta').textContent = [c.accountName, windowText(c)].filter(Boolean).join(' · ');
    $('chatStatusBtn').textContent = c.status === 'open' ? 'סגירה' : 'פתיחה מחדש';
    // Someone who is no longer on the team can't be picked, so they show as unassigned.
    draw('chatAssignee', `<option value="">לא משויך</option>${chat.team.map(member =>
      `<option value="${escapeHtml(member.id)}">${escapeHtml(member.name)}${member.id === myId ? ' (אני)' : ''}</option>`).join('')}`);
    if (document.activeElement !== $('chatAssignee')) $('chatAssignee').value = c.assigneeId || '';
    $('chatTakeBtn').hidden = c.status !== 'open' || Boolean(c.assigneeId);
    $('chatProblem').textContent = PROBLEM_TEXT[c.replyProblem] || '';
    $('chatProblem').hidden = c.canReply;
    $('replyInput').disabled = !c.canReply;
    $('replySend').disabled = !c.canReply;
    const count = chat.customer.conversationCount;
    $('customerInfo').textContent = `לקוח מאז ${updateDateTimeFmt.format(new Date(chat.customer.createdAt)).split(',')[0]} · ${count === 1 ? 'שיחה אחת' : `${count} שיחות`}`;
    renderTimeline();
  }

  async function loadChat() {
    const id = openId;
    if (!id) return;
    const request = ++chatRequest;
    try {
      const data = await api(`/api/conversations/${id}`);
      if (request !== chatRequest || id !== openId) return;
      const first = !chat;
      chat = data;
      renderChat();
      $('chatBody').hidden = false;
      if (first) {
        setChatStatus('');
        growReply(); // only now that the box is on screen can it be measured
        $('chatLog').scrollTop = $('chatLog').scrollHeight;
      }
    } catch (e) {
      if (request !== chatRequest || id !== openId) return;
      if (e.status === 404) {
        closeChat();
        loadList();
        return;
      }
      console.error('Could not load the conversation:', e);
      if (!chat) setChatStatus('לא ניתן היה לטעון את השיחה. ננסה שוב בעוד רגע.');
    }
  }

  function setChatStatus(text) {
    $('chatStatus').textContent = text;
    $('chatStatus').hidden = !text;
  }

  // A short message above the reply box. Stays until the next action.
  function setNotice(text) {
    $('chatNotice').textContent = text;
    $('chatNotice').hidden = !text;
  }

  function saveDrafts() {
    if (!openId) return;
    const draft = draftFor(openId);
    if (draft.reply !== $('replyInput').value) Object.assign(draft, { reply: $('replyInput').value, replyId: null });
    if (draft.note !== $('noteInput').value) Object.assign(draft, { note: $('noteInput').value, noteId: null });
  }

  function toggleNoteForm(show) {
    $('noteForm').hidden = !show;
    $('replyForm').hidden = show;
    if (show) $('noteInput').focus();
  }

  function toggleCustomer(show) {
    $('customerForm').hidden = !show;
    $('chatNameBtn').setAttribute('aria-expanded', String(show));
    if (!show || !chat) return;
    for (const field of ['name', 'phone', 'email']) $('customerForm').elements[field].value = chat.customer[field] || '';
  }

  function openChat(id) {
    saveDrafts();
    if (id !== openId) {
      openId = id;
      chat = null;
      delete shown.chatLog;
      $('chatLog').innerHTML = '';
      $('chatBody').hidden = true;
      setChatStatus('טוען…');
      setNotice('');
      toggleCustomer(false);
      const draft = draftFor(id);
      $('replyInput').value = draft.reply;
      $('noteInput').value = draft.note;
      toggleNoteForm(false);
    }
    $('inbox').classList.add('chat-open');
    if ($('chatBackBtn').offsetWidth || matchMedia('(max-width: 759px)').matches) document.dispatchEvent(new CustomEvent('layer:open')); // js/gestures.js
    $('chatEmpty').hidden = true;
    renderList();
    restartChatPolling();
  }

  function closeChat() {
    saveDrafts();
    const id = openId;
    openId = null;
    chat = null;
    chatRequest += 1;
    clearTimeout(chatTimer);
    $('inbox').classList.remove('chat-open');
    $('chatBody').hidden = true;
    setChatStatus('');
    $('chatEmpty').hidden = false;
    renderList();
    if (id) [...$('inboxList').children].find(row => row.dataset.id === id)?.focus();
  }

  function growReply() {
    const input = $('replyInput');
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight + 3, 160, window.innerHeight * 0.3)}px`;
  }

  // Runs one action at a time per button and always lets go of it.
  async function withButton(btn, action) {
    if (btn.disabled) return;
    btn.disabled = true;
    try {
      await action();
    } finally {
      btn.disabled = false;
      if (chat) renderChat(); // the reply button may need to stay off
    }
  }

  function sendReply() {
    return withButton($('replySend'), async () => {
      saveDrafts();
      const id = openId;
      const draft = draftFor(id);
      if (!draft.reply.trim() || !chat) return;
      draft.replyId = draft.replyId || crypto.randomUUID();
      const text = draft.reply;
      setNotice('');
      try {
        const last = chat.messages[chat.messages.length - 1];
        await api('/api/messages', {
          method: 'POST',
          body: { conversationId: id, clientId: draft.replyId, body: text, seenMessageId: last && last.id }
        });
        if (draft.reply === text) Object.assign(draft, { reply: '', replyId: null });
        // Anything typed while it was on its way stays in the box.
        if (id === openId && $('replyInput').value === text) $('replyInput').value = '';
        growReply();
      } catch (e) {
        if (id !== openId) return;
        if (e.reason === 'new_messages') setNotice('הגיעה הודעה חדשה בזמן שכתבתם. בדקו אותה ושלחו שוב אם התשובה עדיין מתאימה.');
        else if (PROBLEM_TEXT[e.reason]) setNotice(PROBLEM_TEXT[e.reason]);
        else if (e.status === 400) setNotice('ההודעה ארוכה מדי.');
        else setNotice('ההודעה לא נשלחה. בדקו את החיבור ונסו שוב.');
      }
      await Promise.all([loadChat(), loadList()]);
      if (id === openId) $('chatLog').scrollTop = $('chatLog').scrollHeight;
    });
  }

  function saveNote() {
    return withButton($('noteSave'), async () => {
      saveDrafts();
      const id = openId;
      const draft = draftFor(id);
      if (!draft.note.trim()) return;
      draft.noteId = draft.noteId || crypto.randomUUID();
      setNotice('');
      try {
        await api('/api/conversation-notes', { method: 'POST', body: { conversationId: id, clientId: draft.noteId, body: draft.note } });
        Object.assign(draft, { note: '', noteId: null });
        if (id !== openId) return;
        $('noteInput').value = '';
        toggleNoteForm(false);
      } catch (e) {
        setNotice(e.status === 400 ? 'ההערה ארוכה מדי.' : 'ההערה לא נשמרה. נסו שוב.');
      }
      await loadChat();
      if (id === openId) $('chatLog').scrollTop = $('chatLog').scrollHeight;
    });
  }

  async function changeConversation(change) {
    if (!chat) return;
    const id = openId;
    setNotice('');
    try {
      await api(`/api/conversations/${id}`, { method: 'PATCH', body: { version: chat.conversation.version, ...change } });
    } catch (e) {
      if (id === openId) {
        setNotice(e.reason === 'changed' ? 'מישהו אחר עדכן את השיחה לפניכם. זה המצב העדכני.'
          : e.reason === 'already_open' ? 'ללקוח הזה כבר יש שיחה פתוחה חדשה יותר.'
            : 'העדכון לא נשמר. נסו שוב.');
      }
    }
    $('chatAssignee').blur(); // let the server's answer show, also after a conflict
    await Promise.all([loadChat(), loadList()]);
  }

  async function resend(messageId) {
    const message = chat && chat.messages.find(m => m.id === messageId);
    if (!message) return;
    const sure = message.status !== 'unconfirmed' || await askConfirm(
      'ייתכן שההודעה כבר הגיעה ללקוח. שליחה חוזרת עלולה לשלוח אותה פעמיים.',
      { title: 'לשלוח שוב?', okLabel: 'שליחה חוזרת' }
    );
    if (!sure) return;
    setNotice('');
    try {
      await api(`/api/messages/${messageId}`, { method: 'PATCH', body: { action: 'resend' } });
    } catch (e) {
      setNotice(PROBLEM_TEXT[e.reason] || (e.status === 409 ? 'מצב ההודעה השתנה בינתיים.' : 'ההודעה לא נשלחה. נסו שוב.'));
    }
    loadChat();
  }

  async function deleteNote(noteId) {
    if (!await askConfirm('למחוק את ההערה?', { title: 'מחיקת הערה', okLabel: 'מחיקה', danger: true })) return;
    try {
      await api(`/api/conversation-notes/${noteId}`, { method: 'DELETE' });
    } catch (e) {
      if (e.status !== 404) setNotice('ההערה לא נמחקה. נסו שוב.');
    }
    loadChat();
  }

  // ---------- Polling ----------
  // The dashboard hides its main area when nobody is signed in.
  const visible = () => enabled && !document.hidden && !document.querySelector('.dash-main').hidden;
  const onPage = () => visible() && activePage === 'messages';

  function restartListPolling() {
    clearTimeout(listTimer);
    if (!onPage()) return;
    loadList().then(() => {
      clearTimeout(listTimer);
      if (onPage()) listTimer = setTimeout(restartListPolling, LIST_POLL_MS);
    });
  }

  function restartChatPolling() {
    clearTimeout(chatTimer);
    if (!onPage() || !openId) return;
    loadChat().then(() => {
      clearTimeout(chatTimer);
      if (onPage() && openId) chatTimer = setTimeout(restartChatPolling, CHAT_POLL_MS);
    });
  }

  // On other pages only the number on the button is kept fresh, and slowly.
  async function refreshBadge() {
    clearTimeout(badgeTimer);
    if (!enabled) return;
    if (visible() && activePage !== 'messages') {
      try {
        setBadge((await api('/api/conversations?limit=1')).waiting);
      } catch (e) { /* it's only a badge */ }
    }
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(refreshBadge, BADGE_POLL_MS);
  }

  function resume() {
    restartListPolling();
    restartChatPolling();
  }

  // ---------- Events ----------
  $('noteOpenBtn').innerHTML = ICONS.edit;
  $('inboxList').addEventListener('click', (e) => {
    const row = e.target.closest('.inbox-row');
    if (row) openChat(row.dataset.id);
  });
  let searchTimer = null;
  $('inboxSearch').addEventListener('input', () => {
    limit = PAGE_STEP;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(restartListPolling, 250);
  });
  $('inboxFilters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-filter]');
    if (!btn) return;
    filter = btn.dataset.filter;
    limit = PAGE_STEP;
    $('inboxFilters').querySelectorAll('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    conversations = [];
    renderList();
    setListStatus('טוען…');
    restartListPolling();
  });
  $('inboxMore').addEventListener('click', () => { limit += PAGE_STEP; restartListPolling(); });

  $('chatBackBtn').addEventListener('click', closeChat);
  $('chatNameBtn').addEventListener('click', () => toggleCustomer($('customerForm').hidden));
  $('chatTakeBtn').addEventListener('click', e => withButton(e.currentTarget, () => changeConversation({ assigneeId: myId })));
  $('chatAssignee').addEventListener('change', e => changeConversation({ assigneeId: e.target.value || null }));
  $('chatStatusBtn').addEventListener('click', e => withButton(e.currentTarget, () =>
    changeConversation({ status: chat.conversation.status === 'open' ? 'closed' : 'open' })));
  $('chatLog').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (document.activeElement?.matches('textarea')) document.activeElement.blur(); // both ask first, so put the phone's keyboard away
    if (btn.dataset.action === 'resend') resend(btn.closest('[data-message-id]').dataset.messageId);
    if (btn.dataset.action === 'delete-note') deleteNote(btn.closest('[data-note-id]').dataset.noteId);
  });

  $('replyInput').addEventListener('input', growReply);
  // Pressing a button would take the focus from the text box, which brings the bottom menu back
  // and moves the button away mid-press. Keeping the focus also keeps the phone's keyboard open.
  $('chatBody').addEventListener('mousedown', (e) => { if (e.target.closest('button')) e.preventDefault(); });
  // Enter sends where there's a real keyboard; on a phone it starts a new line.
  $('replyInput').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !window.matchMedia('(pointer: fine)').matches) return;
    e.preventDefault();
    sendReply();
  });
  $('replyForm').addEventListener('submit', (e) => { e.preventDefault(); sendReply(); });
  $('noteOpenBtn').addEventListener('click', () => { saveDrafts(); toggleNoteForm(true); });
  $('noteCancel').addEventListener('click', () => { saveDrafts(); toggleNoteForm(false); });
  $('noteForm').addEventListener('submit', (e) => { e.preventDefault(); saveNote(); });

  $('customerCancel').addEventListener('click', () => toggleCustomer(false));
  $('customerForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const { name, phone, email } = e.currentTarget.elements;
    withButton($('customerSave'), async () => {
      try {
        await api(`/api/customers/${chat.customer.id}`, { method: 'PATCH', body: { name: name.value, phone: phone.value, email: email.value } });
        toggleCustomer(false);
        setNotice('');
      } catch (err) {
        setNotice('פרטי הלקוח לא נשמרו. נסו שוב.');
      }
      await Promise.all([loadChat(), loadList()]);
    });
  });

  // ---------- Test channel ----------
  modals.testMessage = $('testMessageModal');
  $('testMessageBtn').addEventListener('click', () => {
    $('testMessageNote').textContent = '';
    openModal('testMessage');
  });
  $('testMessageForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    const { name, phone, text } = form.elements;
    withButton($('testMessageSend'), async () => {
      try {
        await api('/api/test-channel', {
          method: 'POST',
          body: { action: 'message', name: name.value, phone: phone.value.replace(/[^\d+]/g, ''), text: text.value }
        });
        text.value = '';
        closeModals();
        // It takes a moment to go through the same steps as a real message.
        setTimeout(resume, 600);
      } catch (err) {
        $('testMessageNote').textContent = err.status === 400 ? 'בדקו את מספר הטלפון ואת ההודעה.' : 'ההודעה לא נשלחה. נסו שוב.';
      }
    });
  });

  // ---------- Start ----------
  // js/dashboard.js announces the signed-in business and every page change.
  function start() {
    const next = Boolean(currentBusiness && currentBusiness.messagingEnabled);
    if (!next && activePage === 'messages') showPage('home');
    enabled = next;
    myId = currentUserId;
    $('messagesNavBtn').hidden = !enabled;
    $('testMessageBtn').hidden = !perms.isAdmin;
    clearTimeout(badgeTimer);
    if (!enabled) return;
    refreshBadge();
    resume();
  }
  document.addEventListener('business:ready', start);
  document.addEventListener('page:shown', resume);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
  if (currentBusiness) start();
})();
