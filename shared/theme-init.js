// Kjøres synkront i <head> for å unngå blink av feil tema.
try { document.documentElement.classList.add(localStorage.getItem('mode') || 'auto'); } catch (e) { document.documentElement.classList.add('auto'); }
