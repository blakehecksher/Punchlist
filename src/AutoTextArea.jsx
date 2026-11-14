import { useLayoutEffect, useRef } from "react";

// Keep stored site conditions as strings while allowing the printed text to
// wrap instead of disappearing behind the edge of a single-line input.
export default function AutoTextArea({ value, ...props }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const element = ref.current;
    let width = 0;
    const size = () => {
      element.style.height = "auto";
      element.style.height = `${element.scrollHeight + 2}px`;
    };
    size();
    const observer = new ResizeObserver(() => {
      if (width !== element.clientWidth) { width = element.clientWidth; size(); }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [value]);
  return <textarea {...props} ref={ref} rows={1} value={value} />;
}
