import StoryPermalink from "./StoryPermalink";

export default function StoryPage({ params }: { params: { id: string } }) {
  return <StoryPermalink id={params.id} />;
}
