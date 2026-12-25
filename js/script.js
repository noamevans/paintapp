// ===== Mobile menu toggle =====
const burgerBtn = document.getElementById('burgerBtn');
const mobileMenu = document.getElementById('mobileMenu');

function closeMenu() {
  mobileMenu.classList.remove('open');
  burgerBtn.setAttribute('aria-expanded', 'false');
}

burgerBtn.addEventListener('click', () => {
  const isOpen = mobileMenu.classList.toggle('open');
  burgerBtn.setAttribute('aria-expanded', String(isOpen));
});

mobileMenu.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', closeMenu);
});

// ===== Sticky header shadow on scroll =====
const header = document.getElementById('siteHeader');
window.addEventListener('scroll', () => {
  header.classList.toggle('scrolled', window.scrollY > 10);
});

// ===== Scroll reveal animation =====
const revealEls = document.querySelectorAll('.reveal');
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.12 });

revealEls.forEach(el => observer.observe(el));

// ===== Footer year =====
document.getElementById('year').textContent = new Date().getFullYear();

// ===== Contact form (demo submit) =====
const form = document.getElementById('contactForm');
const formNote = document.getElementById('formNote');

form.addEventListener('submit', (e) => {
  e.preventDefault();
  // The form doesn't send anywhere yet; count submissions in Grafana so lost enquiries are
  // visible. Never attach the form's fields (name, phone) to the event. The random id only
  // stops Faro de-duplicating repeat submissions (it drops an event identical to the last).
  window.faro?.api?.pushEvent('contact_form_submitted', {
    submission: (window.crypto?.randomUUID?.() || String(Date.now()))
  });
  // Say so: people who think they were heard wait for a call that never comes.
  formNote.textContent = 'הטופס עדיין לא פעיל והפנייה לא נשלחה. אפשר להתקשר אלינו או לשלוח הודעה בוואטסאפ.';
});
