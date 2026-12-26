import type { APIRoute } from "astro";
import { library } from "../../../content-build/library";

export const getStaticPaths = () => library().map((b) => ({ params: { book: b.book.id }, props: { book: b.book } }));
export const GET: APIRoute = ({ props }) => new Response(JSON.stringify(props.book));
