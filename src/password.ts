export const passwordRules = [
  {
    label: "Al menos 8 caracteres",
    test: (value: string) => value.length >= 8,
  },
  {
    label: "Una mayúscula",
    test: (value: string) => /[A-ZÁÉÍÓÚÜÑ]/.test(value),
  },
  {
    label: "Una minúscula",
    test: (value: string) => /[a-záéíóúüñ]/.test(value),
  },
  { label: "Un número", test: (value: string) => /\d/.test(value) },
  {
    label: "Un carácter especial",
    test: (value: string) => /[^\p{L}\p{N}\s]/u.test(value),
  },
];
export const validPassword = (value: string) =>
  passwordRules.every((rule) => rule.test(value));
