import { Injectable } from "@angular/core";
import { Task } from "../model/task";
import { Group } from "../model/group.enum";
import { Language } from "../model/language.enum";

@Injectable({
    providedIn: "root",
})
export class TaskService {
    loadedTasks: Task[] = [];
    chosenLanguage: Language = Language.ENGLISH;

    // ---------------------------------------------------------------------
    // HOW THE TASK LISTS WORK
    //
    // 1) The task id is the POSITION in the list (1, 2, 3, ...). Both lists below keep the
    //    order of the FLOW prompt table, so id 7 = Prompt 7 in the PDF. Do not reorder
    //    them, and add new tasks (e.g. practice tasks) at the END of the list.
    //
    // 2) Groups are difficulty rounds. The app shows them in this order and shuffles the
    //    tasks inside each round:
    //        Group.P  practice (shown first, always in list order, not shuffled)
    //        Group.A  easiest   (round 1)
    //        Group.B  middle    (round 2)
    //        Group.C  hardest   (round 3)
    // ---------------------------------------------------------------------

    germanTasks = [
        // 1-3 Löschen
        {
            title: "Löschen: ein Knoten",
            description: "Wie würden Sie den Print-Knoten „Value you entered is 0“ löschen?",
            group: Group.A,
        },
        {
            title: "Löschen: nur der Pfeil",
            description:
                "Wie würden Sie nur den Pfeil zwischen dem „Yes“ des zweiten IF und seinem Print-Knoten entfernen?",
            group: Group.B,
        },
        {
            title: "Löschen: zwei Knoten",
            description: "Wie würden Sie die beiden Print-Knoten auf der rechten Seite gleichzeitig löschen?",
            group: Group.C,
        },
        // 4-5 Umbenennen
        {
            title: "Umbenennen: Variable",
            description: "Wie würden Sie die Variable i in count umbenennen?",
            group: Group.A,
        },
        {
            title: "Umbenennen: überall",
            description:
                "Wie würden Sie die Variable i überall, wo sie verwendet wird (in Set Variable, in beiden IFs und in den Print-Knoten), in x umbenennen?",
            group: Group.C,
        },
        // 6-8 Bearbeiten
        {
            title: "Bearbeiten: Startwert",
            description: "Wie würden Sie den Startwert 0 in 5 ändern?",
            group: Group.A,
        },
        {
            title: "Bearbeiten: Bedingung",
            description: "Wie würden Sie die Bedingung i > 0 in i > 10 ändern?",
            group: Group.B,
        },
        {
            title: "Bearbeiten: Knotentext",
            description:
                "Wie würden Sie den Text des Print-Knotens „i is a +ve Number“ in „Positive“ ändern?",
            group: Group.C,
        },
        // 9-11 Erstellen
        {
            title: "Erstellen: Print-Knoten",
            description:
                "Wie würden Sie einen neuen Print-Knoten zwischen Set Variable und dem ersten IF einfügen?",
            group: Group.B,
        },
        {
            title: "Erstellen: IF im leeren Bereich",
            description: "Wie würden Sie einen neuen IF-Knoten im leeren Bereich oben links erstellen?",
            group: Group.A,
        },
        {
            title: "Erstellen: IF zwischen den IFs",
            description:
                "Wie würden Sie einen neuen IF-Knoten zwischen dem ersten IF und dem zweiten IF einfügen?",
            group: Group.C,
        },
        // 12-14 Verbinden
        {
            title: "Verbinden: Schleife",
            description:
                "Wie würden Sie den Ablauf nach dem ersten Print-Knoten zurück zu Set Variable führen (eine Schleife)?",
            group: Group.B,
        },
        {
            title: "Verbinden: zwei Print-Knoten",
            description:
                "Wie würden Sie den Print-Knoten „Value you entered is 0“ mit dem Print-Knoten „i is a -ve Number“ verbinden, sodass sie nacheinander ausgeführt werden?",
            group: Group.A,
        },
        {
            title: "Verbinden: Pfeil umlenken",
            description:
                "Wie würden Sie den „No“-Pfeil des ersten IF auf den Print-Knoten „i is a -ve Number“ statt auf das zweite IF zeigen lassen?",
            group: Group.C,
        },
        // 15-17 Verschieben und Kopieren
        {
            title: "Verschieben und Kopieren: ein Knoten verschieben",
            description:
                "Wie würden Sie den Print-Knoten „i is a -ve Number“ links neben das zweite IF verschieben?",
            group: Group.A,
        },
        {
            title: "Verschieben und Kopieren: zwei Knoten verschieben",
            description:
                "Wie würden Sie die beiden Print-Knoten auf der rechten Seite auswählen und gemeinsam nach links verschieben?",
            group: Group.C,
        },
        {
            title: "Verschieben und Kopieren: Knoten kopieren",
            description: "Wie würden Sie eine Kopie des Print-Knotens „i is a +ve Number“ erstellen?",
            group: Group.B,
        },
        // 18-20 Navigation und IDE-Bedienung
        {
            title: "Navigation und IDE-Bedienung: Rückgängig",
            description: "Wie würden Sie Ihre letzte Aktion rückgängig machen?",
            group: Group.A,
        },
        {
            title: "Navigation und IDE-Bedienung: Zoomen",
            description: "Wie würden Sie auf das erste IF hineinzoomen?",
            group: Group.B,
        },
        {
            title: "Navigation und IDE-Bedienung: Flussdiagramm verschieben",
            description:
                "Wie würden Sie das gesamte Flussdiagramm auf dem Bildschirm nach rechts verschieben?",
            group: Group.C,
        },
        // 21-22 Übung (generic shapes, shown first)
        {
            title: "Übung: Löschen",
            description: "Wie würden Sie den „Red Star“ löschen?",
            group: Group.P,
        },
        {
            title: "Übung: Verbinden",
            description: "Wie würden Sie den „Blue Circle“ mit dem „Green Square“ verbinden?",
            group: Group.P,
        },
    ];

    englishTasks = [
        // 1-3 Deleting
        {
            title: "Deleting: one node",
            description: "How would you delete the Print node “Value you entered is 0”?",
            group: Group.A,
        },
        {
            title: "Deleting: arrow only",
            description: "How would you remove only the arrow between the “Yes” of the second IF and its Print node?",
            group: Group.B,
        },
        {
            title: "Deleting: two nodes",
            description: "How would you delete the two Print nodes on the right at the same time?",
            group: Group.C,
        },
        // 4-5 Renaming
        {
            title: "Renaming: variable",
            description: "How would you rename the variable i to count?",
            group: Group.A,
        },
        {
            title: "Renaming: everywhere",
            description:
                "How would you rename the variable i to x everywhere it is used (in Set Variable, both IFs and the Print nodes)?",
            group: Group.C,
        },
        // 6-8 Editing
        {
            title: "Editing: start value",
            description: "How would you change the starting value 0 to 5?",
            group: Group.A,
        },
        {
            title: "Editing: condition",
            description: "How would you change the condition i > 0 to i > 10?",
            group: Group.B,
        },
        {
            title: "Editing: node text",
            description: "How would you change the text of the Print node “i is a +ve Number” to “Positive”?",
            group: Group.C,
        },
        // 9-11 Creating
        {
            title: "Creating: Print node",
            description: "How would you add a new Print node between Set Variable and the first IF?",
            group: Group.B,
        },
        {
            title: "Creating: IF in empty area",
            description: "How would you create a new IF node in the empty area at the top left?",
            group: Group.A,
        },
        {
            title: "Creating: IF between IFs",
            description: "How would you add a new IF node between the first IF and the second IF?",
            group: Group.C,
        },
        // 12-14 Connecting
        {
            title: "Connecting: loop",
            description: "How would you make the flow go back to Set Variable after the first Print node (a loop)?",
            group: Group.B,
        },
        {
            title: "Connecting: two Print nodes",
            description:
                "How would you connect the Print node “Value you entered is 0” to the Print node “i is a -ve Number”, so that they run one after the other?",
            group: Group.A,
        },
        {
            title: "Connecting: redirect arrow",
            description:
                "How would you make the “No” arrow of the first IF point to the Print node “i is a -ve Number” instead of the second IF?",
            group: Group.C,
        },
        // 15-17 Moving and copying
        {
            title: "Moving and copying: move one node",
            description: "How would you move the Print node “i is a -ve Number” to the left of the second IF?",
            group: Group.A,
        },
        {
            title: "Moving and copying: move two nodes",
            description: "How would you select the two Print nodes on the right and move them together to the left?",
            group: Group.C,
        },
        {
            title: "Moving and copying: copy node",
            description: "How would you make a copy of the Print node “i is a +ve Number”?",
            group: Group.B,
        },
        // 18-20 Navigation and IDE operation
        {
            title: "Navigation and IDE operation: undo",
            description: "How would you undo your last action?",
            group: Group.A,
        },
        {
            title: "Navigation and IDE operation: zoom in",
            description: "How would you zoom in on the first IF?",
            group: Group.B,
        },
        {
            title: "Navigation and IDE operation: move flowchart",
            description: "How would you move the whole flowchart to the right on the screen?",
            group: Group.C,
        },
        // 21-22 Practice (generic shapes, shown first)
        {
            title: "Practice: delete shape",
            description: "How would you delete the Red Star?",
            group: Group.P,
        },
        {
            title: "Practice: connect shapes",
            description: "How would you connect the Blue Circle to the Green Square?",
            group: Group.P,
        },
    ];

    public initData(language: Language): Task[] {
        this.chosenLanguage = language;
        console.log("Chosen Language: ", this.chosenLanguage);
        const loadedTasks: Task[] = [];
        let id = 1;
        const resets = 0;
        let tasks = [];

        if (this.chosenLanguage == Language.GERMAN) {
            tasks = this.germanTasks;
        } else {
            tasks = this.englishTasks;
        }

        for (const task of tasks) {
            loadedTasks.push(new Task(id, task.title, task.description, task.group, resets, this.chosenLanguage));
            id++;
        }

        return this.randomiseByGroup(loadedTasks);
    }

    public randomiseByGroup(tasks: Task[]): Task[] {
        const groupP: Task[] = tasks.filter((task) => task.group === Group.P);
        const groupA: Task[] = tasks.filter((task) => task.group === Group.A);
        const groupB: Task[] = tasks.filter((task) => task.group === Group.B);
        const groupC: Task[] = tasks.filter((task) => task.group === Group.C);

        const shuffleArray = (array: Task[]) => {
            for (let i = array.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [array[i], array[j]] = [array[j], array[i]];
            }
        };

        // Practice tasks (group P) keep their list order, so "Task 1 of 2" is always the same
        shuffleArray(groupA);
        shuffleArray(groupB);
        shuffleArray(groupC);

        const shuffledList: Task[] = groupP.concat(groupA, groupB, groupC);

        shuffledList.forEach((task, index) => {
            task.taskNumber = index + 1;
        });
        console.log("Loaded Tasks: ", shuffledList);
        this.loadedTasks = shuffledList;

        return shuffledList;
    }
}