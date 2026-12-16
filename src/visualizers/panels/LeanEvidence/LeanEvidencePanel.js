/*globals define, _, WebGMEGlobal*/
/**
 * Shows the evidence page (src/evidence) for the open project inside the WebGME client.
 */

define([
    'js/PanelBase/PanelBaseWithHeader',
    'js/PanelManager/IActivePanel'
], function (PanelBaseWithHeader, IActivePanel) {
    'use strict';

    function LeanEvidencePanel(layoutManager, params) {
        var options = {};
        var mounted = WebGMEGlobal.gmeConfig.client.mountedPath || '';
        options[PanelBaseWithHeader.OPTIONS.LOGGER_INSTANCE_NAME] = 'LeanEvidencePanel';
        options[PanelBaseWithHeader.OPTIONS.NO_SCROLLING] = true;
        PanelBaseWithHeader.apply(this, [options, layoutManager]);

        this._frame = document.createElement('iframe');
        this._frame.title = 'Proof evidence';
        this._frame.style.cssText = 'border:0;width:100%;height:100%;display:block';
        this._frame.src = mounted + '/evidence/?project=' +
            encodeURIComponent(params.client.getActiveProjectId());
        this.$el.append(this._frame);
        this.setTitle('Evidence');
    }

    _.extend(LeanEvidencePanel.prototype, PanelBaseWithHeader.prototype);
    _.extend(LeanEvidencePanel.prototype, IActivePanel.prototype);

    LeanEvidencePanel.prototype.onResize = function (width, height) {
        this._frame.style.width = width + 'px';
        this._frame.style.height = height + 'px';
    };

    return LeanEvidencePanel;
});
