// Keyboard + mouse input. Tracks held keys, one-shot action edges (pressed
// this frame), and the mouse position / click edge for the menu buttons.

export function createInput() {
  const input = {
    keys: new Set(),
    pressed: new Set(), // keys pressed since the last consume
    mouseX: 0,
    mouseY: 0,
    clicked: false, // a click edge waiting to be consumed
    clickX: 0,
    clickY: 0,
    attach(canvas) {
      window.addEventListener('keydown', (e) => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) {
          e.preventDefault();
        }
        if (!e.repeat) input.pressed.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
        input.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      });
      window.addEventListener('keyup', (e) => {
        input.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      });
      window.addEventListener('blur', () => input.keys.clear());
      canvas.addEventListener('mousemove', (e) => {
        const r = canvas.getBoundingClientRect();
        input.mouseX = (e.clientX - r.left) * (canvas.width / r.width);
        input.mouseY = (e.clientY - r.top) * (canvas.height / r.height);
      });
      canvas.addEventListener('mousedown', (e) => {
        const r = canvas.getBoundingClientRect();
        input.clickX = (e.clientX - r.left) * (canvas.width / r.width);
        input.clickY = (e.clientY - r.top) * (canvas.height / r.height);
        input.clicked = true;
      });
    },
    held(...names) {
      return names.some((n) => input.keys.has(n));
    },
    // True once per physical press; consumes the edge.
    wasPressed(...names) {
      for (const n of names) {
        if (input.pressed.has(n)) {
          input.pressed.delete(n);
          return true;
        }
      }
      return false;
    },
    endFrame() {
      input.pressed.clear();
    },
    // Driving input for the world: throttle/brake 0..1, steer -1..1.
    drive() {
      const throttle = input.held('ArrowUp', 'w') ? 1 : 0;
      const brake = input.held('ArrowDown', 's') ? 1 : 0;
      const left = input.held('ArrowLeft', 'a') ? 1 : 0;
      const right = input.held('ArrowRight', 'd') ? 1 : 0;
      return {
        throttle,
        brake,
        steer: right - left,
        handbrake: input.held(' '),
      };
    },
    // Consume a click edge; returns the click point or null.
    takeClick() {
      if (!input.clicked) return null;
      input.clicked = false;
      return { x: input.clickX, y: input.clickY };
    },
  };
  return input;
}

// Hit-test helper for menu buttons.
export function inside(point, rect) {
  return point && point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
}
