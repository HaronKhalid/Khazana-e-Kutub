import type { Book } from "../lib/types";
import { mount } from "./entry";
import { Home } from "./Home";

await mount((data) => <Home books={JSON.parse(data("books")) as Book[]} />);
