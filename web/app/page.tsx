import { ClerkIntro } from "./components/landing/clerk-intro";
import { DeskIntro } from "./components/landing/desk-intro";
import { TerminalStory } from "./components/landing/terminal-story";
import { ProcessStory } from "./components/landing/process-story";
import {
  ExploreStory,
  HonestStory,
  InboxStory,
  KeyHolderStory,
} from "./components/landing/book-story";
import { FooterStory } from "./components/landing/footer-story";
import { publicAgentKey } from "../lib/public-agent";

export default function Home() {
  return (
    <main className="landing signal-landing">
      <ClerkIntro agentKey={publicAgentKey()} />
      <DeskIntro />
      <ProcessStory />
      <TerminalStory />
      <InboxStory />
      <KeyHolderStory />
      <ExploreStory />
      <HonestStory />
      <FooterStory />
    </main>
  );
}
