import IntegrationsContent from "./IntegrationsContent";

export const instant = false;

export default async function IntegrationsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <IntegrationsContent slug={slug} />;
}
