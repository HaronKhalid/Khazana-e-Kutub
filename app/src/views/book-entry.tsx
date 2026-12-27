import type { Book } from "../lib/types";
import { BookPage } from "./BookPage";
import { mount } from "./entry";

await mount((data) => <BookPage book={JSON.parse(data("book")) as Book} />);
