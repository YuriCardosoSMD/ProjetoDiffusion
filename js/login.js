const STORAGE_KEY = 'diffusion_saved_student_id';
const studentInput = document.getElementById('student-id');
const studentForm = document.getElementById('student-login-form');

// Carrega o código salvo ao abrir a página
const savedCode = localStorage.getItem(STORAGE_KEY);
if (savedCode) {
  studentInput.value = savedCode;
}

// Salva enquanto digita
studentInput.addEventListener('input', () => {
  localStorage.setItem(STORAGE_KEY, studentInput.value.trim().toUpperCase());
});

// Garante que fique salvo e redireciona para PaginaUnidades.html
studentForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const code = studentInput.value.trim().toUpperCase();
  if (!code) return;

  localStorage.setItem(STORAGE_KEY, code);
  window.location.href = `PaginaUnidades.html?codigo=${encodeURIComponent(code)}`;
});
