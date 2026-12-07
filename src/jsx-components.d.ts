declare module '*.jsx' {
  import type { ComponentType } from 'react';
  const Component: ComponentType<{ state?: string; size?: number; label?: string }>;
  export default Component;
}
