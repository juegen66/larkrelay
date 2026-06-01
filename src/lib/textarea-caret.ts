const CARET_MIRROR_PROPERTIES = [
  "direction",
  "boxSizing",
  "width",
  "height",
  "overflowX",
  "overflowY",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "fontStyle",
  "fontVariant",
  "fontWeight",
  "fontStretch",
  "fontSize",
  "fontSizeAdjust",
  "lineHeight",
  "fontFamily",
  "textAlign",
  "textTransform",
  "textIndent",
  "textDecoration",
  "letterSpacing",
  "wordSpacing",
  "tabSize",
] as const;

export function getTextareaCaretOffset(
  textarea: HTMLTextAreaElement,
  position: number,
) {
  const mirror = document.createElement("div");
  const computed = window.getComputedStyle(textarea);

  mirror.style.position = "absolute";
  mirror.style.visibility = "hidden";
  mirror.style.whiteSpace = "pre-wrap";
  mirror.style.wordWrap = "break-word";
  mirror.style.overflow = "hidden";

  for (const property of CARET_MIRROR_PROPERTIES) {
    mirror.style[property] = computed[property];
  }

  mirror.style.width = `${textarea.clientWidth}px`;

  const textBefore = textarea.value.slice(0, position);
  const textAfter = textarea.value.slice(position) || ".";

  mirror.textContent = textBefore;

  const marker = document.createElement("span");
  marker.textContent = textAfter;
  mirror.appendChild(marker);

  document.body.appendChild(mirror);

  const top =
    marker.offsetTop +
    Number.parseFloat(computed.borderTopWidth || "0") +
    Number.parseFloat(computed.paddingTop || "0");
  const left =
    marker.offsetLeft +
    Number.parseFloat(computed.borderLeftWidth || "0") +
    Number.parseFloat(computed.paddingLeft || "0");

  document.body.removeChild(mirror);

  return { top, left };
}
