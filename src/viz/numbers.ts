// Числа изнутри: биты целого числа, число с плавающей точкой, текст в UTF-8
import { h } from "../ui/dom.ts";
import { button, select, textInput, toggle } from "./kit.ts";

type P = Record<string, unknown>;

// ───────────────────────── bits ─────────────────────────

export function bitsWidget(p: P): HTMLElement {
  let width = Number(p.width ?? 8);
  let signed = Boolean(p.signed);
  const showChar = Boolean(p.showChar);
  const mask = () => (width === 32 ? 0xffffffff : (1 << width) - 1);
  let value = ((Number(p.value ?? 0) >>> 0) & mask()) >>> 0; // беззнаковое представление битов

  const cells = h("div", { class: "bits-cells" });
  const info = h("div", { class: "bits-info" });
  const note = h("div", { class: "viz-note" });
  const input = textInput("", (v) => {
    const parsed = parseInt_(v);
    if (parsed === null) return;
    const min = signed ? -(2 ** (width - 1)) : 0;
    const max = signed ? 2 ** (width - 1) - 1 : 2 ** width - 1;
    if (parsed < min || parsed > max) {
      note.textContent = `В ${width} бит ${signed ? "со знаком" : "без знака"} помещаются числа от ${min} до ${max}. Лишние старшие биты отбрасываются.`;
    } else note.textContent = "";
    value = ((parsed >>> 0) & mask()) >>> 0;
    render(false);
  }, { placeholder: "число: 42, 0x2A, 0b101010, -5", style: "width: 16em" });

  function signedValue(v: number) {
    return v >= 2 ** (width - 1) ? v - 2 ** width : v;
  }

  function render(updateInput = true) {
    cells.replaceChildren();
    cells.style.setProperty("--bits", String(width));
    for (let i = width - 1; i >= 0; i--) {
      const on = ((value >>> i) & 1) === 1;
      const weight = signed && i === width - 1 ? `−${2 ** i}` : String(2 ** i);
      const cell = h(
        "button",
        { class: `bit${on ? " on" : ""}${signed && i === width - 1 ? " sign" : ""}${i % 4 === 0 && i ? " nibble-end" : ""}`, type: "button", title: `бит ${i}: вес ${weight}` },
        h("span", { class: "bit-weight" }, width <= 16 ? weight : ""),
        h("span", { class: "bit-value" }, on ? "1" : "0"),
        h("span", { class: "bit-index" }, String(i)),
      );
      cell.addEventListener("click", () => {
        value = (value ^ (2 ** i)) >>> 0;
        note.textContent = "";
        render();
      });
      cells.append(cell);
    }
    const unsigned = value >>> 0;
    const hex = unsigned.toString(16).toUpperCase().padStart(width / 4, "0");
    const rows: [string, string][] = [
      ["Без знака", String(unsigned)],
      ["Со знаком (доп. код)", String(signedValue(unsigned))],
      ["Шестнадцатеричная", `0x${hex}`],
      ["Двоичная", `0b${unsigned.toString(2).padStart(width, "0").replace(/(.{4})(?=.)/g, "$1_")}`],
    ];
    if (showChar && width <= 16) {
      const ch = unsigned >= 32 && unsigned !== 127 ? String.fromCodePoint(unsigned) : "(управляющий)";
      rows.push(["Символ с этим кодом", ch]);
    }
    info.replaceChildren(
      ...rows.map(([k, v]) =>
        h("div", { class: `bits-row${(k.startsWith("Со знаком") && signed) || (k === "Без знака" && !signed) ? " main" : ""}` }, h("span", {}, k), h("code", {}, v)),
      ),
    );
    if (updateInput) input.value = String(signed ? signedValue(unsigned) : unsigned);
  }

  const op = (label: string, fn: (v: number) => number, explain?: (before: number, after: number) => string) =>
    button(label, () => {
      const before = value;
      const raw = fn(value);
      const wrapped = ((raw % 2 ** width) + 2 ** width) % 2 ** width;
      value = wrapped >>> 0;
      note.textContent = explain ? explain(before, value) : "";
      render();
    });

  const overflowNote = (before: number, after: number) => {
    if (!signed && before === mask() && after === 0) return `Переполнение: ${mask()} + 1 не помещается в ${width} бит, перенос из старшего бита теряется, получился 0.`;
    if (signed && signedValue(before) === 2 ** (width - 1) - 1 && signedValue(after) < 0)
      return `Переполнение со знаком: ${2 ** (width - 1) - 1} + 1 превратилось в ${signedValue(after)}. Старший бит стал 1, а он означает минус.`;
    return "";
  };
  const underflowNote = (before: number, after: number) => {
    if (!signed && before === 0 && after === mask()) return `0 − 1 без знака «заворачивается» в ${mask()}: все биты стали единицами.`;
    return "";
  };

  const controls = h(
    "div",
    { class: "viz-controls" },
    input,
    op("+1", (v) => v + 1, overflowNote),
    op("−1", (v) => v - 1, underflowNote),
    op("<< 1", (v) => v * 2, () => "Сдвиг влево на 1 = умножение на 2. Старший бит выпадает."),
    op(">> 1", (v) => Math.floor(v / 2), () => "Сдвиг вправо на 1 = деление на 2 нацело. Младший бит выпадает."),
    op("NOT", (v) => ~v >>> 0, () => (signed ? "Инверсия всех битов. В дополнительном коде NOT x = −x − 1." : "Инверсия всех битов.")),
    p.signedToggle === false
      ? null
      : toggle("со знаком", signed, (v) => {
          signed = v;
          render();
        }),
    select(
      "",
      [4, 8, 16, 32].map((w) => ({ value: String(w), label: `${w} бит` })),
      String(width),
      (v) => {
        width = Number(v);
        value = (value & mask()) >>> 0;
        render();
      },
    ),
  );
  render();
  return h("div", { class: "viz-bits" }, cells, info, controls, note);
}

function parseInt_(text: string): number | null {
  const t = text.trim().replace(/_/g, "").toLowerCase();
  if (!t) return null;
  const neg = t.startsWith("-");
  const body = neg ? t.slice(1) : t;
  let n: number;
  if (/^0x[0-9a-f]+$/.test(body)) n = parseInt(body.slice(2), 16);
  else if (/^0b[01]+$/.test(body)) n = parseInt(body.slice(2), 2);
  else if (/^0o[0-7]+$/.test(body)) n = parseInt(body.slice(2), 8);
  else if (/^\d+$/.test(body)) n = parseInt(body, 10);
  else return null;
  return neg ? -n : n;
}

// ───────────────────────── float ─────────────────────────

/** Точное десятичное значение числа double (без округления). */
export function exactDecimal(x: number): string {
  if (!Number.isFinite(x)) return String(x);
  if (x === 0) return Object.is(x, -0) ? "-0" : "0";
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, x);
  const bits = view.getBigUint64(0);
  const sign = bits >> 63n ? "-" : "";
  const expBits = Number((bits >> 52n) & 0x7ffn);
  let mant = bits & ((1n << 52n) - 1n);
  let exp: number;
  if (expBits === 0) exp = -1074;
  else {
    mant |= 1n << 52n;
    exp = expBits - 1075;
  }
  if (exp >= 0) return sign + (mant << BigInt(exp)).toString();
  const k = -exp;
  const digits = (mant * 5n ** BigInt(k)).toString().padStart(k + 1, "0");
  const intPart = digits.slice(0, digits.length - k);
  const frac = digits.slice(digits.length - k).replace(/0+$/, "");
  return sign + intPart + (frac ? "." + frac : "");
}

export function floatWidget(p: P): HTMLElement {
  let bits64 = Number(p.bits ?? 32) === 64;
  let typed = String(p.value ?? 0.1);
  let raw = 0n; // биты числа
  const strip = h("div", { class: "float-strip" });
  const formula = h("div", { class: "float-formula" });
  const exact = h("div", { class: "float-exact" });
  const input = textInput(typed, (v) => {
    typed = v;
    fromTyped();
    render(false);
  }, { style: "width: 12em" });

  const layout = () => (bits64 ? { total: 64, exp: 11, mant: 52, bias: 1023 } : { total: 32, exp: 8, mant: 23, bias: 127 });

  function fromTyped() {
    const n = Number(typed.replace(",", "."));
    if (Number.isNaN(n) && typed.trim().toLowerCase() !== "nan") return;
    const view = new DataView(new ArrayBuffer(8));
    if (bits64) {
      view.setFloat64(0, n);
      raw = view.getBigUint64(0);
    } else {
      view.setFloat32(0, n);
      raw = BigInt(view.getUint32(0));
    }
  }

  function valueOf(): number {
    const view = new DataView(new ArrayBuffer(8));
    if (bits64) {
      view.setBigUint64(0, raw);
      return view.getFloat64(0);
    }
    view.setUint32(0, Number(raw));
    return view.getFloat32(0);
  }

  function render(updateInput = true) {
    const L = layout();
    strip.replaceChildren();
    for (let i = L.total - 1; i >= 0; i--) {
      const on = ((raw >> BigInt(i)) & 1n) === 1n;
      const part = i === L.total - 1 ? "sign" : i >= L.mant ? "exp" : "mant";
      const b = h("button", { class: `fbit ${part}${on ? " on" : ""}`, type: "button", title: `бит ${i}` }, on ? "1" : "0");
      b.addEventListener("click", () => {
        raw ^= 1n << BigInt(i);
        render();
      });
      strip.append(b);
    }
    const sign = Number((raw >> BigInt(L.total - 1)) & 1n);
    const e = Number((raw >> BigInt(L.mant)) & ((1n << BigInt(L.exp)) - 1n));
    const m = raw & ((1n << BigInt(L.mant)) - 1n);
    const v = valueOf();
    const maxE = 2 ** L.exp - 1;
    let explain: string;
    if (e === maxE) explain = m === 0n ? `Порядок из одних единиц и пустая мантисса: это ${sign ? "−" : "+"}бесконечность.` : "Порядок из одних единиц и непустая мантисса: это NaN, «не число».";
    else if (e === 0) explain = m === 0n ? "Все биты порядка и мантиссы нули: это ноль (бывает +0 и −0)." : `Порядок 0: «ненормализованное» число, без скрытой единицы: 0.мантисса × 2^${1 - L.bias}.`;
    else {
      const frac = Number(m) / 2 ** L.mant;
      explain = `(−1)^${sign} × 1.${m.toString(2).padStart(L.mant, "0").replace(/0+$/, "") || "0"}₂ × 2^(${e} − ${L.bias}) = ${sign ? "−" : ""}${(1 + frac).toPrecision(8)} × 2^${e - L.bias}`;
    }
    formula.replaceChildren(
      h("div", {}, h("span", { class: "tag sign" }, `знак ${sign}`), " ", h("span", { class: "tag exp" }, `порядок ${e} (${e.toString(2).padStart(L.exp, "0")})`), " ", h("span", { class: "tag mant" }, `мантисса ${L.mant} бит`)),
      h("div", { class: "note" }, explain),
    );
    const exactStr = exactDecimal(v);
    const typedN = Number(typed.replace(",", "."));
    const rows = [h("div", {}, "Хранится точно: ", h("code", { class: "long" }, exactStr))];
    if (Number.isFinite(typedN) && Number.isFinite(v) && updateInput === false) {
      const diff = v - typedN;
      if (diff !== 0) rows.push(h("div", { class: "note" }, `Вы ввели ${typed}, но точно в ${L.total} битах его не записать: хранится ближайшее представимое число (строка выше). Ошибка: ${diff.toExponential(2)}.`));
      else rows.push(h("div", { class: "note" }, "Это число хранится без ошибки: оно — сумма степеней двойки, которая уместилась в мантиссу."));
    }
    exact.replaceChildren(...rows);
    if (updateInput) {
      typed = String(v);
      input.value = typed;
    }
  }

  fromTyped();
  const controls = h(
    "div",
    { class: "viz-controls" },
    h("span", { class: "note" }, "Число:"),
    input,
    ...["0.1", "0.5", "1", "-2.75", "1e-40", "16777217", "Infinity"].map((s) =>
      button(s, () => {
        typed = s;
        input.value = s;
        fromTyped();
        render(false);
      }),
    ),
    select(
      "",
      [
        { value: "32", label: "float32" },
        { value: "64", label: "float64 (как в Python)" },
      ],
      bits64 ? "64" : "32",
      (v) => {
        bits64 = v === "64";
        fromTyped();
        render(false);
      },
    ),
  );
  render(false);
  return h("div", { class: "viz-float" }, strip, formula, exact, controls);
}

// ───────────────────────── utf8 ─────────────────────────

export function utf8Widget(p: P): HTMLElement {
  let value = String(p.text ?? "Hi, Мир! 👋");
  const showUtf16 = Boolean(p.utf16);
  const list = h("div", { class: "utf8-chars" });
  const summary = h("div", { class: "utf8-summary" });
  const enc = new TextEncoder();
  const input = textInput(value, (v) => {
    value = v;
    render();
  }, { style: "width: 100%" });

  function prefixLen(byte: number, first: boolean): number {
    if (!first) return 2;
    if (byte < 0x80) return 1;
    if (byte >> 5 === 0b110) return 3;
    if (byte >> 4 === 0b1110) return 4;
    return 5;
  }

  function render() {
    list.replaceChildren();
    const chars = Array.from(value);
    let total = 0;
    chars.forEach((ch, idx) => {
      const cp = ch.codePointAt(0)!;
      const bytes = [...enc.encode(ch)];
      total += bytes.length;
      const bin = bytes.map((b, i) => {
        const s = b.toString(2).padStart(8, "0");
        const k = prefixLen(b, i === 0);
        return h("span", { class: "utf8-byte" }, h("span", { class: "utf8-prefix" }, s.slice(0, k)), h("span", { class: `utf8-payload c${idx % 6}` }, s.slice(k)));
      });
      const units = ch.length;
      list.append(
        h(
          "div",
          { class: `utf8-char n${bytes.length}` },
          h("div", { class: "utf8-glyph" }, ch === " " ? "␠" : ch),
          h("div", { class: "utf8-cp" }, `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`),
          h("div", { class: "utf8-hex" }, bytes.map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ")),
          h("div", { class: "utf8-bin" }, bin),
          h("div", { class: "note" }, `${bytes.length} байт${bytes.length === 1 ? "" : bytes.length < 5 ? "а" : ""}${showUtf16 ? ` · UTF-16: ${units}` : ""}`),
        ),
      );
    });
    const utf16 = value.length;
    summary.replaceChildren(
      h("span", {}, "Символов (кодовых точек): ", h("b", {}, String(chars.length)), " — это len(s) в Python"),
      h("span", {}, "Байт в UTF-8: ", h("b", {}, String(total)), " — это len(s.encode())"),
      h("span", {}, "Единиц UTF-16: ", h("b", {}, String(utf16)), " — это s.length в JavaScript"),
    );
  }
  render();
  return h(
    "div",
    { class: "viz-utf8" },
    h("div", { class: "viz-controls" }, input),
    h(
      "div",
      { class: "viz-controls" },
      ...["Hi!", "Привет", "€ и ₽", "👋🏽", "é = e + ́"].map((s) =>
        button(s, () => {
          value = s === "é = e + ́" ? "é é" : s;
          input.value = value;
          render();
        }),
      ),
    ),
    summary,
    list,
  );
}
