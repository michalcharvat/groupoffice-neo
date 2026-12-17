/* Fixture for coreMemberDiff.mjs: one GOUI class (TypeScript), public members only. */
import {Component, DataSourceStore, t} from "@intermesh/goui";

export class NoteDetail extends Component {
	public title: string = "";
	private secret = 1;
	protected hidden(): void {}
	static readonly KIND = "note";
	public onLoad = (id: string) => this.load(id);

	constructor(public entity: string, protected store?: DataSourceStore) {
		super();
		jmapds<Note>("Note").get(["1"]);
		this.fire("load", this);
	}

	load(id: string): void {
		client.set("Note", {update: {[id]: {}}, ifInState: "s1"});
		this.el.addEventListener("keydown", (e: KeyboardEvent) => {
			switch (e.key) {
				case "Escape": break;
			}
			if (e.key != " ") return;
		});
	}

	get count(): number { return 0; }
}

type AllowedMethod = "Note/destroy";

export class Entity {
	Delete(): void {}
}
