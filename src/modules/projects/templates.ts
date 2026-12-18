export const PROJECT_TEMPLATES = {
  blank: { label: "Blank", stages: [] as string[], tasks: [] as string[] },
  website: {
    label: "Website",
    stages: ["Discovery", "Content plan", "Design sign-off", "Build", "QA", "Launch"],
    tasks: ["Kick-off call", "Sitemap", "Wireframes", "Homepage design", "Build pages", "Cross-browser QA", "Go live checklist"],
  },
  app: {
    label: "Mobile app",
    stages: ["Discovery", "UX flows", "UI design", "Build", "Beta & QA", "Store submission"],
    tasks: ["User stories", "Flows", "Design system", "Auth", "Core screens", "Beta build", "Store listing"],
  },
  brand: {
    label: "Brand sprint",
    stages: ["Kick-off", "Research", "Concepts", "Refinement", "Final deck"],
    tasks: ["Workshop", "Moodboards", "Logo concepts", "Type & colour", "Guidelines deck"],
  },
} as const;

export type TemplateKey = keyof typeof PROJECT_TEMPLATES;
