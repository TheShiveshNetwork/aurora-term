import { Bot, FolderOpen, Search, SquareTerminal } from "lucide-react";
import { Shortcut, WelcomeAction, WelcomePage } from "../components/layout/WelcomePage";
import { chooseFolder } from "../lib/navigation";

export function NewWindowView() {
  return (
    <div className="flex-1 min-h-0">
      <WelcomePage
        title="Aurora"
        description="Open a folder to start your agentic session."
        actions={
          <WelcomeAction
            label="Open Folder"
            icon={<FolderOpen size={24} />}
            shortcut="open-folder"
            onClick={() => void chooseFolder()}
          />
        }
        tips={[
          {
            icon: <Search size={16} />,
            text: (
              <>
                Press <Shortcut id="command-palette" /> to search for files and settings.
              </>
            ),
          },
          { icon: <Bot size={16} />, text: "Switch to the agent view in the header to work with the AI agent." },
          {
            icon: <SquareTerminal size={16} />,
            text: "Once a folder is open, you can create, edit, and run files through the integrated terminal and AI assistant.",
          },
        ]}
      />
    </div>
  );
}
