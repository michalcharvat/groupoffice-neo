/* Fixture for coreMemberDiff.mjs: one ExtJS class with every kind of item the rules extract. */
go.fixture.NoteGrid = Ext.extend(go.grid.GridPanel, {
	entityStore: "Note",
	initComponent: function () { // plumbing: not a member
		this.addEvents('select', {rowdblclick: true});
		go.fixture.NoteGrid.superclass.initComponent.call(this);
	},
	_private: 1,
	autoReload: true,
	reload() {
		if (this.permissionLevel < go.permissionLevels.write) {
			return;
		}
		go.Jmap.request({method: "Note/set", params: {ifInState: this.state, '#ids': {resultOf: 'c0'}}});
		go.Db.store("NoteBook").get([1]);
		GO.request({url: 'notes/note/export'});
		this.fireEvent('saved', this);
	},
	onKey: function (e) {
		if (e.getKey() === e.ENTER) {}
		var keys = [{key: Ext.EventObject.ESC, fn: Ext.emptyFn}, {key: 46}];
		var sel = this.getSelectionModel().getSelections().length ? t("Delete") : t("Nothing selected");
		var phone = GO.util.isMobileOrTablet() ? 1 : 0;
	}
});

go.fixture.util = {
	format: function (v) { return v; }
};

Ext.define('go.fixture.Defined', {extend: 'Ext.Panel', title: t("Notes")});

// review cases: a comment before the class body, quoted keys, templates, escapes, numeric keys
go.fixture.Commented = Ext.extend(go.fixture.NoteGrid, /* doc */ {
	"url": `notes/note/list`,
	"entity": 'NoteBook',
	commented() {
		this.addEvents(`opened`);
		GO.request({"params": {"calculateTotal": true}});
		var keys = [{key: 0x25}, {key: '40'}, {Home}];
		t('Caf\u00e9');
	}
});
