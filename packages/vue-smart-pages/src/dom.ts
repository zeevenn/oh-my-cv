import type { PageSize, PageMargins } from "./types";

const NEW_PAGE_CLASS = "md-it-newpage";

const _elementHeight = (element: Element) => {
  const style = window.getComputedStyle(element);

  const marginTop = parseFloat(style.marginTop) || 0;
  const marginBottom = parseFloat(style.marginBottom) || 0;

  return element.clientHeight + marginTop + marginBottom;
};

const _createPage = (size: PageSize, margins: Required<PageMargins>) => {
  const page = document.createElement("div");

  page.dataset.scope = "vue-smart-pages";
  page.dataset.part = "page";

  page.style.height = `${size.height}px`;
  setWidthAndMargins(page, size, margins);

  return page;
};

export const setWidthAndMargins = (
  element: HTMLElement,
  size: PageSize,
  margins: Required<PageMargins>
) => {
  element.style.width = `${size.width}mm`;
  element.style.padding = `${margins.top}px ${margins.right}px ${margins.bottom}px ${margins.left}px`;
};

export const breakPage = (
  target: HTMLElement,
  size: PageSize,
  margins: Required<PageMargins>,
  splitLists = false
) => {
  const maxHeight = size.height - margins.top - margins.bottom;
  const children = Array.from(target.children);
  const pages: HTMLElement[] = [];

  let accHeight = 0;
  let page: HTMLElement;

  const newPage = () => {
    page = _createPage(size, margins);
    pages.push(page);
    target.appendChild(page);
    accHeight = 0;
  };

  newPage();

  children.forEach((child) => {
    if (splitLists && child.matches("ul, ol") && child.children.length) {
      const ordered = child.tagName === "OL";
      const reversed = child.hasAttribute("reversed");
      let nextNumber = child.hasAttribute("start")
        ? Number(child.getAttribute("start"))
        : reversed
          ? child.children.length
          : 1;

      const newList = () => {
        const list = child.cloneNode(false) as HTMLElement;
        if (ordered) list.setAttribute("start", String(nextNumber));
        page.appendChild(list);
        return list;
      };

      let list = newList();
      Array.from(child.children).forEach((item) => {
        if (ordered && item.hasAttribute("value")) {
          nextNumber = Number(item.getAttribute("value"));
        }
        list.appendChild(item);

        if (
          accHeight + _elementHeight(list) > maxHeight &&
          (accHeight > 0 || list.children.length > 1)
        ) {
          list.removeChild(item);
          if (!list.children.length) list.remove();
          newPage();
          list = newList();
          list.appendChild(item);
        }

        // shortcut: oversized list items stay intact; split their contents if needed.
        nextNumber += reversed ? -1 : 1;
      });

      accHeight += _elementHeight(list);
      child.remove();
      return;
    }

    const childHeight = _elementHeight(child);

    if (
      (accHeight > 0 && accHeight + childHeight > maxHeight) ||
      child.classList.contains(NEW_PAGE_CLASS)
    ) {
      newPage();
    }

    page.appendChild(child);
    accHeight += childHeight;
  });

  target.replaceChildren(...pages);
};
