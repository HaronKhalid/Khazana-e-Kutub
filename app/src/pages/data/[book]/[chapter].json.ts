import type { APIRoute } from "astro";
import { library } from "../../../content-build/library";

export const getStaticPaths = () =>
  library().flatMap((b) => b.chapters.map((c) => ({ params: { book: b.book.id, chapter: c.id }, props: { chapter: c } })));
export const GET: APIRoute = ({ props }) => new Response(JSON.stringify(props.chapter));
