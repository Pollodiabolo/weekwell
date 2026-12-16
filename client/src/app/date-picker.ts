export function openDatePicker(id: string): void {
  const input = document.getElementById(id);
  if (input instanceof HTMLInputElement) {
    input.focus();
    if (navigator.userActivation?.isActive) {
      input.showPicker?.();
    }
  }
}
