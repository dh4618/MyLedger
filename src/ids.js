// Time-ordered enough to be readable in stored JSON, random enough not to collide.
// Its own module so anything that mints an id — tasks, goals, eggs — can without
// importing a component.
export const genId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
