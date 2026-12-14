// Версии Python-пакетов в тренажёре. Одни и те же для игры и для проверки курса.
export const PYODIDE_VERSION = "314.0.8";
export const PYODIDE_CDN = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;
// Пакеты из сборки Pyodide: грузятся сразу
export const BASE_PACKAGES = ["micropip", "tzdata"];
// Для глав о Django: ставим с PyPI через micropip (как pip install)
export const DJANGO_PYODIDE_PACKAGES = ["pydantic"];
export const DJANGO_PIP_PACKAGES = ["django==6.1.4", "django-ninja==1.8.0"];
