import { useRef } from 'react';
import { Button } from './Button';

/** A real, focusable Button that opens the file picker; the <input type="file"> stays hidden. */
export default function FileButton({ accept, multiple = false, onChange, children, ...buttonProps }) {
  const inputRef = useRef(null);
  return (
    <>
      <input ref={inputRef} type="file" accept={accept} multiple={multiple} onChange={onChange} hidden tabIndex={-1} />
      <Button {...buttonProps} onClick={() => inputRef.current?.click()}>{children}</Button>
    </>
  );
}
