import type { Book } from "../lib/types";
import { mount } from "./entry";
import { Library } from "./Library";

await mount((data) => <Library books={JSON.parse(data("books")) as Book[]} index={data("index")} />);
